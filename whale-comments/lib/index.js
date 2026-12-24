// 鲸鱼侧边栏的服务端：读本地账本、改开关、转交引擎命令。不直接发评论，也不碰密码和 cookie 内容。
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { CRED_FILE, DSH_HOME, ENGINE_DIR } from './paths.js'
import { healthStore, readState, safety } from './data.js'
import { applyBrowseModelToSession, findActiveBrowseSession, listHostCatalog, readActualSessionModel, readWhaleConfigRaw, readWriterKeyStatus, writeWhaleConfigAtomic, WRITER_PRESETS } from './models.js'

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BV = /BV[0-9A-Za-z]{10}/

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(obj))
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', c => { size += c.length; if (size > limit) { reject(Error('内容太长')); req.destroy(); return } chunks.push(c) })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}
function isLoopbackReq(req) {
  const host = String(req.headers?.host ?? '').toLowerCase()
  const h = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0]
  return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(h)
}

let nodePath = null
/** DSH 跑在 Electron 里，process.execPath 不是 node；沿用引擎自己的查找办法。 */
// 命令崩了时 Node 最后一行只有版本号，挑真正写着原因的那行
const plain = out => (out.match(/^\w*Error: .+$/m)?.[0] ?? out.trim().split('\n').filter(l => !/^Node\.js v/.test(l)).join('\n').trim()).slice(-300)

async function engineRun(args, timeout = 90_000) {
  if (!nodePath) {
    const { pathToFileURL } = await import('node:url')
    nodePath = (await import(pathToFileURL(path.join(ENGINE_DIR, 'tools', 'lib', 'nodebin.mjs')).href)).NODE_EXE
  }
  return new Promise(resolve => execFile(nodePath, [path.join(ENGINE_DIR, 'tools', 'bili.mjs'), ...args], { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
    (err, stdout, stderr) => {
      let data = null
      try { data = JSON.parse(String(stdout).trim()) } catch {}
      resolve({ ok: !err, data, text: err?.killed ? '等太久了，没有跑完' : plain(String(stderr || stdout || err?.message || '')) })
    }))
}

// 收件箱只在点按钮时请求，读到的内容不存盘
async function fetchReplies(hours = 72) {
  let cred
  try { cred = JSON.parse(fs.readFileSync(CRED_FILE, 'utf8')) } catch { return { ok: false, error: '还没有登录' } }
  if (!cred?.sessdata) return { ok: false, error: '还没有登录' }
  const headers = { 'user-agent': UA, referer: 'https://message.bilibili.com/', cookie: `SESSDATA=${cred.sessdata}; bili_jct=${cred.bili_jct || ''}; buvid3=${cred.buvid3 || ''}` }
  const since = Date.now() - hours * 3600_000
  const pull = async kind => {
    const r = await fetch(`https://api.bilibili.com/x/msgfeed/${kind}?build=0&mobi_app=web`, { headers, signal: AbortSignal.timeout(15000) })
    const j = await r.json()
    if (j.code !== 0) throw Error(j.code === -101 ? '登录失效了，请重新扫码' : `B 站返回 ${j.code} ${j.message || ''}`)
    return (j.data?.items ?? []).map(it => ({ id: `${kind}-${it.id}`, kind, who: String(it.user?.nickname ?? ''), at: Number(it.reply_time || it.at_time || 0) * 1000,
      text: String(it.item?.source_content || it.item?.title || '').replace(/\s+/g, ' ').trim(),
      mine: String(it.item?.target_reply_content || it.item?.root_reply_content || '').replace(/\s+/g, ' ').trim(),
      link: /^https:\/\/([a-z]+\.)?bilibili\.com\//.test(it.item?.uri ?? '') ? it.item.uri : '' })).filter(x => x.at >= since)
  }
  const got = await Promise.allSettled([pull('reply'), pull('at')])
  if (got.every(g => g.status === 'rejected')) return { ok: false, error: got[0].reason.message }
  return { ok: true, items: got.flatMap(g => g.value ?? []).sort((a, b) => b.at - a.at) }
}

export default {
  name: '@local/whale-comments',
  inject: ['webServer', 'connection'],
  apply(ctx) {
    function rejected(req, res, peer) {
      let trusted = isLoopbackReq(req)
      const conn = ctx.get('connection') || ctx.connection
      if (!trusted) {
        try {
          if (typeof conn?.isTrustedRequest === 'function') trusted = conn.isTrustedRequest(req) === true
          else if (typeof conn?.isTrusted === 'function') trusted = conn.isTrusted(req) === true
        } catch {}
      }
      if (!trusted) { sendJson(res, 403, { ok: false, error: '不受信任的访问来源' }); return true }
      try {
        // DSH 0.3.0+：webServer.register 默认 auth="required" 已通过 webserver/authorize 校验并传入 peer，
        // 同时 HostConnectionService 提供 conn.admit(req) 取代旧版 conn.requestRejection(req)。
        if (conn && typeof conn.admit === 'function') {
          if (peer && !peer.signal?.aborted) return false
          const adm = conn.admit(req)
          if (adm && 'rejection' in adm) {
            res.statusCode = typeof adm.rejection === 'number' ? adm.rejection : 403
            res.end()
            return true
          }
          return false
        }
        if (!conn || typeof conn.requestRejection !== 'function') {
          sendJson(res, 503, { ok: false, error: '信任栅栏不可用' })
          return true
        }
        const code = conn.requestRejection(req)
        if (code === undefined || code === null || code === false) return false
        res.statusCode = typeof code === 'number' ? code : 403
        res.end()
        return true
      } catch {
        sendJson(res, 503, { ok: false, error: '信任栅栏异常' })
        return true
      }
    }

    const disposers = []
    const route = (method, name, handler) => disposers.push(ctx.webServer.register({
      kind: 'exact', path: '/whale-comments/api/' + name,
      handler: async (req, res, peer) => {
        if (rejected(req, res, peer)) return
        try {
          if (![].concat(method).includes(req.method)) return sendJson(res, 405, { ok: false, error: '请求方式不对' })
          const body = req.method === 'POST' ? JSON.parse(await readBody(req) || '{}') : null
          const out = await handler(body, req)
          sendJson(res, out?.ok === false ? 400 : 200, out)
        } catch (e) { sendJson(res, 500, { ok: false, error: String(e?.message || e) }) }
      },
    }))

    route('GET', 'state', () => readState())

    // 两个开关：browse 管自动刷片和点赞，comment 管自动评论
    route('POST', 'switch', async body => {
      const cfg = readWhaleConfigRaw(), life = { ...(cfg.life ?? {}) }
      if (typeof body.browse === 'boolean') life.paused = !body.browse
      if (typeof body.comment === 'boolean') {
        if (body.comment && !cfg.self?.mid) return { ok: false, error: '先登录账号' }
        life.commentPaused = !body.comment
        if (body.comment) life.paused = false      // 不刷片就没有评论，开评论时一起开
      }
      writeWhaleConfigAtomic({ ...cfg, life })
      if (life.paused === false) await engineRun(['life', 'resume'], 15_000)   // 引擎自己还有一个暂停标记，一起放开
      return readState()
    })

    route('POST', 'release', async () => { (await healthStore()).release(); return readState() })
    route('POST', 'recheck', async () => {
      const r = await engineRun(['health', 'recheck', '--json'])
      if (!r.data || r.data.ok === false) return { ok: false, error: r.data?.error || r.text || '复查没有跑起来' }
      return { ok: true, checked: r.data.checked, limited: r.data.limited, state: await readState() }
    })
    route('POST', 'wake', async () => {
      const r = await engineRun(['night', 'trigger', '--go'], 15_000)
      return r.ok ? { ok: true } : { ok: false, error: (r.data?.error || r.text || '现在不能开始').split('\n').at(-1) }
    })
    // 试写：只写给人看，不进发送流程
    route('POST', 'try', async body => {
      const bvid = String(body.bvid ?? '').match(BV)?.[0]
      if (!bvid) return { ok: false, error: '贴一个 B 站视频链接或 BV 号' }
      let r = await engineRun(['draft-comment', '--bvid', bvid, '--preview', '--json'], 170_000)
      if (r.data?.error?.includes('找不到')) {
        const read = await engineRun(['debrief', bvid, '--no-frames', '--json'], 120_000)
        if (!read.data) return { ok: false, error: '没读到这条视频：' + read.text.split('\n').at(-1) }
        const dir = path.join(DSH_HOME, 'whale-work', 'rounds'), file = path.join(dir, `${Date.now()}-try.json`)
        fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(read.data))
        r = await engineRun(['draft-comment', '--bvid', bvid, '--report', file, '--preview', '--json'], 170_000)
      }
      if (!r.data) return { ok: false, error: r.text || '写评模型没有返回' }
      if (r.data.error) return { ok: false, error: r.data.error }
      const d = r.data
      return { ok: true, title: d.title, picked: d.ok ? d.text : '', score: d.score ?? null, why: d.why || d.skipReason || '', candidates: d.candidates ?? [] }
    })
    route('GET', 'replies', () => fetchReplies())
    route('POST', 'limits', async body => {
      const cfg = readWhaleConfigRaw(), next = await safety({ ...cfg.safety, ...body })
      writeWhaleConfigAtomic({ ...cfg, safety: next, risk: { ...cfg.risk, likeDaily: next.likeDaily } })
      return readState()
    })

    route(['GET', 'POST'], 'models', async (body, req) => {
      const cfg = readWhaleConfigRaw(), session = findActiveBrowseSession()
      if (req.method === 'POST') {
        const next = { ...cfg }, b = body.browse, w = body.writer
        if (b) next.browseModel = b.provider && b.model ? { ...cfg.browseModel, provider: String(b.provider), model: String(b.model) } : { provider: '', model: '' }
        if (w?.model && /^https:\/\//.test(w.baseUrl ?? '')) next.commentWriter = { ...cfg.commentWriter, enabled: true, enforce: true, baseUrl: String(w.baseUrl).trim().replace(/\/+$/, ''), model: String(w.model).trim() }
        else if (w) return { ok: false, error: '写评模型需要模型名和 https 开头的接口地址' }
        writeWhaleConfigAtomic(next)
        const applied = b?.model ? await applyBrowseModelToSession(ctx, session?.id, next.browseModel) : null
        return { ok: true, note: applied?.note || '下一轮生效' }
      }
      const [catalog, actual] = await Promise.all([listHostCatalog(ctx), readActualSessionModel(session?.id)])
      return { ok: true, catalog, actual, presets: WRITER_PRESETS, browse: cfg.browseModel ?? {}, writer: { baseUrl: cfg.commentWriter?.baseUrl ?? '', model: cfg.commentWriter?.model ?? '' }, writerKey: readWriterKeyStatus().configured }
    })

    ctx.effect(() => () => { for (const d of disposers) { try { d() } catch {} } })
  },
}
