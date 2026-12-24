// account-health.mjs：这个号的“安全线”。发评前问 gate()，发完记 recordSent()，之后按 1/3/6/24/72 小时复查。
//
// 评论刚发完查是“可见”，几小时后仍可能被折叠；发得太密还会被禁言。
// 所以：① 只相信发出 1 小时以后的结果；② 连续被折叠就停；③ 停了只有本人能放行。
//
// 每个账号一份账本：$DSH_HOME/whale-health/<账号指纹>.json，不含 cookie 和 UID。
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DSH_HOME } from './paths.mjs'

export const HOUR = 3600_000
export const DAY = 24 * HOUR
export const CHECK_MARKS = [1, 3, 6, 24, 72].map(h => h * HOUR)
export const SAFETY_DEFAULTS = Object.freeze({
  maxDaily: 12,         // 试发通过后每天最多几条
  perRound: 3,          // 醒来一次最多几条
  gapMinutes: 5,        // 两条评论至少隔多久，发送时还会再随机多等一会儿
  trialHours: 3,        // 试发那条多久以后仍可见才算通过
  foldStreak: 3,        // 连续几条不可见就停
  replyDaily: 3,        // 回复别人的每日上限
  replyGapMinutes: 10,
  likeDaily: 10,
})
export const ROUND_GAP = 20 * 60000         // 前后不超过这么久、连着发的算同一轮；两次醒来至少隔 1 小时
export const SEND_WAIT = 6 * 60000          // 离上一条不够久时，发送命令最多原地等这么久
export const RESULT_ZH = { visible: '路人可见', folded: '被折叠', deleted: '已被删', closed: '评论区关了', gone: '视频没了', unknown: '没查清' }
const STOP_CODES = { '-102': '账号被封停', 137014: '账号被禁言', 12015: 'B 站要求验证码', '-101': '登录失效' }
const RISK_CODES = new Set([-412, -352, -799, -509, -10403])

export function safetyConfig(input = {}) {
  const out = { ...SAFETY_DEFAULTS }
  const limits = { maxDaily: [1, 12], perRound: [1, 3], gapMinutes: [5, 1440], trialHours: [1, 24], foldStreak: [2, 5], replyDaily: [0, 8], replyGapMinutes: [5, 1440], likeDaily: [0, 30] }
  for (const [k, [min, max]] of Object.entries(limits)) {
    const n = Number(input?.[k])
    if (input?.[k] !== undefined && Number.isFinite(n)) out[k] = Math.min(max, Math.max(min, Math.round(n)))
  }
  return out
}
export const accountKey = cfg => {
  const self = String(cfg?.self?.mid ?? '').trim()
  return self ? crypto.createHash('sha256').update(`${self}|${String(cfg?.owner?.mid ?? '').trim()}`).digest('hex').slice(0, 24) : ''
}
const dayOf = ms => new Date(ms).toLocaleDateString('sv-SE')
const isBad = r => r === 'folded' || r === 'deleted'
const fmtWait = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时${m % 60 ? ` ${m % 60} 分` : ''}` }

/** 把接口返回翻译成结论。anon/own 形如 {code, found}；own 只在匿名读不到时才需要。 */
export function classify(anon, own = null) {
  const code = Number(anon?.code)
  if (code === 0 && anon.found) return 'visible'
  if ([12002, 12061].includes(code)) return 'closed'
  if (code === -404) return 'gone'
  if (code !== 0 && code !== 12006) return 'unknown'
  if (!own) return 'unknown'
  if (Number(own.code) === 0 && own.found) return 'folded'
  if (Number(own.code) === 12006 || (Number(own.code) === 0 && !own.found)) return 'deleted'
  return 'unknown'
}

export function createHealthStore({ cfg, dir = path.join(DSH_HOME, 'whale-health'), now = Date.now } = {}) {
  const key = accountKey(cfg), safety = safetyConfig(cfg?.safety)
  const file = key ? path.join(dir, key + '.json') : ''
  const fresh = () => ({ schema: 1, enteredAt: now(), stop: null, comments: [], stops: [] })
  function read() {
    if (!file) return fresh()
    let raw
    try { raw = fs.readFileSync(file, 'utf8') } catch (e) { if (e.code === 'ENOENT') return fresh(); throw e }
    const s = JSON.parse(raw)      // 坏了就抛错：状态未知时不发，也不拿空账本盖掉它
    if (s?.schema !== 1 || !Array.isArray(s.comments)) throw Error('账号安全账本格式不对，已停止发评：' + file)
    return s
  }
  function tx(fn) {
    if (!file) throw Error('还没有登录账号')
    fs.mkdirSync(dir, { recursive: true })
    const lock = file + '.lock', deadline = Date.now() + 5000
    for (;;) {
      try { fs.mkdirSync(lock); break } catch (e) {
        if (e.code !== 'EEXIST') throw e
        try { if (Date.now() - fs.statSync(lock).mtimeMs > 30000) { fs.rmdirSync(lock); continue } } catch {}
        if (Date.now() > deadline) throw Error('账号安全账本正忙，请稍后再试')
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
      }
    }
    try {
      const s = read(), result = fn(s)
      const tmp = `${file}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify(s, null, 1), { mode: 0o600 })
      fs.renameSync(tmp, file)
      return result
    } finally { try { fs.rmdirSync(lock) } catch {} }
  }

  // 只有放行之后、且不是补录的历史评论才参与判断
  const current = s => s.comments.filter(c => !c.imported && c.at >= s.enteredAt)
  const tops = s => current(s).filter(c => c.kind !== 'reply')
  const judged = list => list.filter(c => c.result === 'visible' || isBad(c.result))
  const trialPassed = s => tops(s).some(c => (c.checks ?? []).some(k => k.result === 'visible' && k.at - c.at >= safety.trialHours * HOUR))

  function level(s = read()) {
    const list = judged(tops(s))
    return { daily: safety.maxDaily, visible: list.filter(c => c.result === 'visible').length, judged: list.length, days: Math.floor((now() - s.enteredAt) / DAY) }
  }

  /** 现在能不能发。返回 {ok, state, reason, until, room}；reason 直接给人看，room 是这一轮还能发几条。 */
  function gate({ kind = 'comment', state = null } = {}) {
    if (!key) return { ok: false, state: 'login', reason: '还没有登录账号' }
    let s
    try { s = state ?? read() } catch (e) { return { ok: false, state: 'broken', reason: e.message } }
    if (s.stop) return { ok: false, state: 'stopped', reason: s.stop.reason, at: s.stop.at }
    if (cfg?.life?.paused === true) return { ok: false, state: 'off', reason: '自动刷片关着' }
    if (cfg?.life?.commentPaused === true) return { ok: false, state: 'off', reason: '自动评论没有打开' }
    const t = now(), passed = trialPassed(s), reply = kind === 'reply'
    if (reply) {
      if (!passed) return { ok: false, state: 'trial', reason: '还在试发阶段，先不回复别人' }
      const list = current(s).filter(c => c.kind === 'reply'), today = list.filter(c => dayOf(c.at) === dayOf(t)).length
      if (today >= safety.replyDaily) return { ok: false, state: 'daily', reason: `今天已回复 ${today} 条，到上限了` }
      const last = Math.max(0, ...current(s).map(c => c.at)), until = last + safety.replyGapMinutes * 60000
      if (until > t) return { ok: false, state: 'gap', until, reason: `离上一条太近，还要等 ${fmtWait(until - t)}` }
      return { ok: true, state: 'normal', reason: '可以回复' }
    }
    const list = tops(s), last = list.at(-1)
    let room = 1
    if (!passed) {
      // 试发：上一条没有结论前不发第二条
      const stale = last && (!last.result || last.result === 'unknown') && t - last.at > DAY   // 一整天都查不清就换一条试
      const pending = last && !stale && !['deleted', 'closed', 'gone'].includes(last.result) ? last : null
      if (pending) {
        const until = pending.at + safety.trialHours * HOUR
        return { ok: false, state: 'trial-wait', until, reason: until > t ? `试发的那条要等 ${fmtWait(until - t)}后复查，通过了再放开` : '试发的那条正在等复查结果' }
      }
      const tried = list.filter(c => dayOf(c.at) === dayOf(t)).length
      if (tried >= 2) return { ok: false, state: 'daily', reason: '今天试发了 2 条都没法判断，明天再试' }
    } else {
      const today = list.filter(c => dayOf(c.at) === dayOf(t)).length
      let round = 0, edge = t
      for (const c of list.toReversed()) { if (edge - c.at >= ROUND_GAP) break; round++; edge = c.at }
      if (today >= safety.maxDaily) return { ok: false, state: 'daily', reason: `今天已发 ${today} 条，到上限了` }
      if (round >= safety.perRound) return { ok: false, state: 'round', reason: `这一轮已发 ${round} 条，剩下的留给下一轮` }
      // 同一轮可以连着发几条，但更早的没查清就先停：查了 6 小时还没结论（多半是网络或评论区问题）才不再卡着
      const late = list.some(c => t - c.at >= 1.5 * HOUR && t - c.at < 6 * HOUR && !(c.checks ?? []).some(k => k.at - c.at >= HOUR && k.result !== 'unknown'))
      if (late) return { ok: false, state: 'checking', reason: '前面的评论还没复查完，确认路人看得到再发下一条' }
      room = Math.min(safety.maxDaily - today, safety.perRound - round)
    }
    if (last) {
      const until = last.at + safety.gapMinutes * 60000
      if (until > t) return { ok: false, state: 'gap', until, room, wait: until - t <= SEND_WAIT, reason: `离上一条太近，还要等 ${fmtWait(until - t)}` }
    }
    return passed ? { ok: true, state: 'normal', room, reason: '可以发' } : { ok: true, state: 'trial', room, reason: '可以试发 1 条' }
  }

  const stopWith = (s, code, reason) => { if (!s.stop) { s.stop = { at: now(), code: String(code), reason }; (s.stops ??= []).push(s.stop); s.stops = s.stops.slice(-20) } }

  function evaluate(s) {
    const list = judged(tops(s)).slice(-safety.foldStreak)
    const first = tops(s).at(-1)
    if (!trialPassed(s) && first?.result === 'folded') return stopWith(s, 'trial-folded', '试发的评论被折叠了，路人看不到')
    if (list.length === safety.foldStreak && list.every(c => isBad(c.result))) stopWith(s, 'fold-streak', `最近连续 ${list.length} 条路人都看不到`)
  }

  return {
    key, file, safety, read, gate, level, trialPassed: () => trialPassed(read()),
    /** 发送成功后立刻记账；此时还不知道可见性。 */
    recordSent: c => tx(s => {
      if (s.comments.some(x => x.rpid === String(c.rpid))) return
      if (!s.stop && !current(s).length) s.enteredAt = Number(c.at ?? now())     // 天数从第一条试发算起，不从建账本算
      s.comments.push({ rpid: String(c.rpid), type: String(c.type ?? 1), oid: String(c.oid), root: String(c.root ?? ''), bvid: String(c.bvid ?? ''),
        title: String(c.title ?? '').slice(0, 200), text: String(c.text ?? '').slice(0, 1000), kind: c.kind === 'reply' ? 'reply' : 'comment',
        ...(c.angle ? { angle: String(c.angle).slice(0, 40) } : {}), at: Number(c.at ?? now()), checks: [], result: null, like: null, replies: null })
      if (s.comments.length > 1500) s.comments = s.comments.slice(-1500)
    }),
    /** 发送被平台以账号级错误拒绝：立即停。 */
    recordRejected: code => tx(s => { const why = STOP_CODES[String(code)]; if (why) stopWith(s, code, why) }),
    /** 到点该查的评论（最近的先查，单次最多 limit 条）。 */
    due(limit = 6) {
      if (!key) return []
      const t = now()
      return read().comments.filter(c => {
        if (c.imported || c.done || (c.retryAt ?? 0) > t) return false
        const last = c.checks?.at(-1)?.at ?? c.at
        return CHECK_MARKS.some(m => c.at + m <= t && last < c.at + m)
      }).sort((a, b) => b.at - a.at).slice(0, limit)
    },
    recordCheck: (rpid, { result, like = null, replies = null, at = now() }) => tx(s => {
      const c = s.comments.find(x => x.rpid === String(rpid))
      if (!c) return
      if (result === 'unknown') {
        c.retryAt = at + 30 * 60000
        if (at - c.at > CHECK_MARKS.at(-1) + DAY) c.done = true
        if (!c.result) c.result = 'unknown'
        return
      }
      delete c.retryAt
      c.checks = [...(c.checks ?? []), { at, result, ...(like !== null ? { like, replies } : {}) }].slice(-8)
      c.result = result
      if (like !== null) { c.like = like; c.replies = replies }
      if (['deleted', 'closed', 'gone'].includes(result) || at - c.at >= CHECK_MARKS.at(-1)) c.done = true
      if (!c.imported && c.at >= s.enteredAt) evaluate(s)
    }),
    /** 本人放行：清掉停发，从试发重新开始。 */
    release: () => tx(s => { s.stop = null; s.enteredAt = now() }),
    stop: reason => tx(s => stopWith(s, 'manual', String(reason).slice(0, 200))),
    importHistory: list => tx(s => {
      const have = new Set(s.comments.map(c => c.rpid)); let n = 0
      for (const c of list) if (!have.has(String(c.rpid))) { s.comments.push({ ...c, rpid: String(c.rpid), imported: true, done: true }); n++ }
      s.comments.sort((a, b) => a.at - b.at); return n
    }),
    /** 真的拿到反馈的评论，给写评当参考。点赞和回复都是别人给的，回复更难得，按 2 倍算。 */
    winners(limit = 8) {
      const score = c => (Number(c.like) || 0) + 2 * (Number(c.replies) || 0)
      return read().comments.filter(c => c.kind !== 'reply' && score(c) >= 3).sort((a, b) => score(b) - score(a)).slice(0, limit)
        .map(c => ({ title: c.title, text: c.text, like: c.like, replies: c.replies }))
    },
    status() {
      const s = read(), t = now(), list = tops(s)
      return { key: !!key, gate: gate({ state: s }), stage: s.stop ? 'stopped' : trialPassed(s) ? 'normal' : 'trial', level: level(s), stop: s.stop, enteredAt: s.enteredAt, safety,
        today: { comments: list.filter(c => dayOf(c.at) === dayOf(t)).length, replies: current(s).filter(c => c.kind === 'reply' && dayOf(c.at) === dayOf(t)).length } }
    },
  }
}

/** 联网复查到点的评论。transport 须是走请求保护的 fetch；遇到频控立即收手，不把“查不了”当“看不见”。 */
export async function recheckDue(store, { transport, headers = {}, limit = 6, json = r => r.json() }) {
  const anonHeaders = { ...headers }; delete anonHeaders.cookie
  const out = { checked: 0, results: {}, limited: false }
  async function probe(c, withLogin) {
    const root = c.root || c.rpid, pages = c.root ? 3 : 1
    let last = { code: NaN, found: null }
    for (let pn = 1; pn <= pages; pn++) {
      const q = new URLSearchParams({ type: c.type, oid: c.oid, root, pn: String(pn), ps: c.root ? '20' : '1' })
      const res = await transport('https://api.bilibili.com/x/v2/reply/reply?' + q, { headers: { ...(withLogin ? headers : anonHeaders), referer: `https://www.bilibili.com/video/${c.bvid}/` } })
      const body = await json(res), code = Number(body?.code)
      if ([412, 429].includes(res.status) || RISK_CODES.has(code)) throw Object.assign(Error('B 站限制了请求频率'), { limited: true })
      const hit = c.root ? (body?.data?.replies ?? []).find(r => String(r.rpid_str ?? r.rpid) === c.rpid) : body?.data?.root
      last = { code, found: hit && String(hit.rpid_str ?? hit.rpid) === c.rpid ? hit : null }
      if (last.found || code !== 0 || !(body?.data?.replies ?? []).length) break
    }
    return last
  }
  for (const c of store.due(limit)) {
    try {
      const anon = await probe(c, false)
      const own = !anon.found && [0, 12006].includes(anon.code) && headers.cookie ? await probe(c, true) : null
      let result = classify(anon, own)
      if (c.root && result === 'deleted') result = 'unknown'     // 楼中楼只翻了前几页，读不到不等于被删
      store.recordCheck(c.rpid, { result, like: anon.found ? Number(anon.found.like) || 0 : null, replies: anon.found ? Number(anon.found.rcount) || 0 : null })
      out.results[c.rpid] = result; out.checked++
    } catch (e) {
      if (e.limited || e.code === 'BILI_TRAFFIC_PAUSED') { out.limited = true; out.error = e.message; break }
      store.recordCheck(c.rpid, { result: 'unknown' }); out.results[c.rpid] = 'unknown'
    }
  }
  return out
}
