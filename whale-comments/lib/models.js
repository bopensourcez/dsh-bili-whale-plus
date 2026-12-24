// 模型目录、当前会话模型、写评模型密钥状态。密钥只报告“有没有”，内容不出本机。
import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { CFG_FILE, DESKTOP_PATCH_FILE, DSH_HOME, WRITER_SECRET_FILE } from './paths.js'

// ── 模型路由配置读写 & DSH 宿主模型目录读取 ─────────────────────────────
const PROVIDER_LABELS = {
  'ark-agent-plan': '火山方舟 Agent Plan',
  'qwen-token-plan-individual': '阿里云 Token Plan',
  deepseek: 'DeepSeek 官方',
  'deepseek-official': 'DeepSeek 官方',
  'opencode-go': 'OpenCode Go',
  google: 'Google Gemini',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  xai: 'xAI Grok',
  grok: 'Grok 订阅',
  codex: 'Codex 订阅',
  antigravity: 'Antigravity',
}

export const WRITER_PRESETS = [
  {
    id: 'ark-agent-plan',
    label: '火山方舟 Agent Plan',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/plan/v3',
    thinking: 'disabled',
    models: [
      { id: 'doubao-seed-2.1-pro', name: '豆包 Seed 2.1 Pro（推荐）' },
      { id: 'doubao-seed-2.1-lite', name: '豆包 Seed 2.1 Lite' },
      { id: 'doubao-seed-evolving', name: '豆包 Seed Evolving' },
      { id: 'kimi-k3', name: 'Kimi K3' },
      { id: 'glm-5.3-flash', name: 'GLM 5.3 Flash' },
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek V4.1 Flash' },
    ],
  },
  {
    id: 'ark-paygo',
    label: '火山方舟 按量付费',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    thinking: 'disabled',
    models: [
      { id: 'doubao-seed-2-1-pro', name: '豆包 Seed 2.1 Pro' },
      { id: 'doubao-seed-2-1-turbo', name: '豆包 Seed 2.1 Turbo' },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容',
    baseUrl: '',
    thinking: '',
    models: [],
  },
]

export function readWhaleConfigRaw() {
  try {
    const o = JSON.parse(fs.readFileSync(CFG_FILE, 'utf8'))
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {}
  } catch {
    return {}
  }
}

export function writeWhaleConfigAtomic(obj) {
  fs.mkdirSync(path.dirname(CFG_FILE), { recursive: true })
  const tmp = `${CFG_FILE}.${process.pid}.${Date.now()}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', 'utf8')
  fs.renameSync(tmp, CFG_FILE)
}

export function readWriterKeyStatus() {
  let fileHas = false
  try {
    if (fs.existsSync(WRITER_SECRET_FILE)) {
      const o = JSON.parse(fs.readFileSync(WRITER_SECRET_FILE, 'utf8'))
      fileHas = Boolean(String(o?.apiKey ?? o?.api_key ?? '').trim())
    }
  } catch {}
  const envSrc = process.env.COMMENT_WRITER_API_KEY
    ? 'env:COMMENT_WRITER_API_KEY'
    : process.env.ARK_AGENT_PLAN_API_KEY
      ? 'env:ARK_AGENT_PLAN_API_KEY'
      : process.env.ARK_API_KEY
        ? 'env:ARK_API_KEY'
        : ''
  return {
    configured: Boolean(envSrc || fileHas),
    source: envSrc || (fileHas ? WRITER_SECRET_FILE : 'missing'),
    secretPath: WRITER_SECRET_FILE,
  }
}

export function findActiveBrowseSession() {
  try {
    const files = fs.readdirSync(DSH_HOME)
      .filter((f) => /^whale-session-.*\.json$/.test(f))
      .map((f) => path.join(DSH_HOME, f))
    let best = null
    for (const p of files) {
      try {
        const st = fs.statSync(p)
        const d = JSON.parse(fs.readFileSync(p, 'utf8'))
        if (d?.sessionRole === 'browse-main' && d?.id) {
          if (!best || st.mtimeMs > best.mtimeMs) best = { id: String(d.id), file: p, mtimeMs: st.mtimeMs }
        }
      } catch {}
    }
    return best
  } catch {
    return null
  }
}

let sessionModelCache = { file: '', mtimeMs: 0, value: null }

export async function readActualSessionModel(sessionId) {
  if (!sessionId) return null
  let target = ''
  try {
    const root = path.join(DSH_HOME, 'sessions')
    for (const dir of fs.readdirSync(root)) {
      const cand = path.join(root, dir, sessionId, 'session.v4.jsonl.zstd')
      if (fs.existsSync(cand)) { target = cand; break }
    }
  } catch {}
  if (!target) return null
  let st
  try { st = fs.statSync(target) } catch { return null }
  if (sessionModelCache.file === target && sessionModelCache.mtimeMs === st.mtimeMs) {
    return sessionModelCache.value
  }
  const value = await new Promise((resolve) => {
    execFile('zstd', ['-dc', target], { maxBuffer: 24 * 1024 * 1024, timeout: 6000 }, (err, stdout) => {
      if (err || !stdout) return resolve(null)
      const lines = stdout.split('\n')
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const ln = lines[i].trim()
        if (!ln) continue
        try {
          const o = JSON.parse(ln)
          const p = o?.payload || o?.data || o
          if (p && typeof p.provider === 'string' && typeof p.model === 'string' && p.provider && p.model) {
            return resolve({ provider: p.provider, model: p.model, eventType: String(o.type || '') })
          }
        } catch {}
      }
      resolve(null)
    })
  })
  sessionModelCache = { file: target, mtimeMs: st.mtimeMs, value }
  return value
}

function parsePatchCatalogFallback() {
  const out = new Map()
  try {
    if (!fs.existsSync(DESKTOP_PATCH_FILE)) return out
    const lines = fs.readFileSync(DESKTOP_PATCH_FILE, 'utf8').split('\n')
    let inPiProviders = false
    let curProvider = ''
    let inModels = false
    let curModel = null
    for (const raw of lines) {
      if (/^- id:\s*llm-pi-ai\b/.test(raw)) { inPiProviders = true; continue }
      if (inPiProviders && /^- id:/.test(raw)) { inPiProviders = false; break }
      if (!inPiProviders) continue
      const provM = raw.match(/^      ([A-Za-z0-9._-]+):\s*$/)
      if (provM) {
        curProvider = provM[1]
        inModels = false
        curModel = null
        if (!out.has(curProvider)) out.set(curProvider, [])
        continue
      }
      if (curProvider && /^        models:\s*$/.test(raw)) { inModels = true; continue }
      if (curProvider && inModels && /^        [A-Za-z]/.test(raw)) { inModels = false; continue }
      if (curProvider && inModels) {
        const idM = raw.match(/^          - id:\s*(.+?)\s*$/)
        if (idM) {
          curModel = { id: idM[1].replace(/^['"]|['"]$/g, ''), name: '' }
          out.get(curProvider).push(curModel)
          continue
        }
        const nameM = raw.match(/^            name:\s*(.+?)\s*$/)
        if (nameM && curModel) {
          curModel.name = nameM[1].replace(/^['"]|['"]$/g, '')
        }
      }
    }
  } catch {}
  return out
}

export async function listHostCatalog(ctx) {
  const map = new Map()
  const add = (provider, id, name = '') => {
    const p = String(provider || '').trim()
    const m = String(id || '').trim()
    if (!p || !m) return
    if (!map.has(p)) map.set(p, new Map())
    const existing = map.get(p).get(m)
    if (!existing || (!existing.name && name)) {
      map.get(p).set(m, { id: m, name: String(name || '') })
    }
  }

  // 1) 从 DSH 宿主 ctx.llm 动态枚举
  try {
    const llm = ctx.get?.('llm') ?? ctx.llm
    if (llm && typeof llm.listProviders === 'function') {
      const providers = await Promise.resolve(llm.listProviders())
      for (const item of (Array.isArray(providers) ? providers : [])) {
        const pid = typeof item === 'string' ? item : String(item?.id ?? item?.provider ?? item?.name ?? '').trim()
        if (!pid) continue
        if (!map.has(pid)) map.set(pid, new Map())
        if (Array.isArray(item?.models)) {
          for (const m of item.models) {
            if (typeof m === 'string') add(pid, m, '')
            else if (m?.id) add(pid, m.id, m.name || m.displayName || '')
          }
        }
        if (typeof llm.listModels === 'function') {
          try {
            const models = await Promise.resolve(llm.listModels(pid))
            for (const m of (Array.isArray(models) ? models : [])) {
              if (typeof m === 'string') add(pid, m, '')
              else if (m?.id) add(pid, m.id, m.name || m.displayName || '')
            }
          } catch {}
        }
      }
    }
  } catch {}

  // 2) 合并 cordis.patch.yml 中显式配置的模型
  for (const [p, list] of parsePatchCatalogFallback().entries()) {
    for (const m of list) add(p, m.id, m.name)
  }

  // 3) 补入当前 agentDefaultModel 与 browseModel
  try {
    const def = (ctx.get?.('agentDefaultModel') ?? ctx.agentDefaultModel)?.currentSelection?.()
    if (def?.provider && def?.model) add(def.provider, def.model, '')
  } catch {}
  const cfg = readWhaleConfigRaw()
  if (cfg.browseModel?.provider && cfg.browseModel?.model) {
    add(cfg.browseModel.provider, cfg.browseModel.model, '')
  }

  return [...map.entries()]
    .map(([provider, modelsMap]) => ({
      provider,
      label: PROVIDER_LABELS[provider] ? `${PROVIDER_LABELS[provider]} (${provider})` : provider,
      models: [...modelsMap.values()],
    }))
    .filter((g) => g.models.length > 0)
    .sort((a, b) => a.provider.localeCompare(b.provider))
}

export async function applyBrowseModelToSession(ctx, sessionId, browseModel) {
  const provider = String(browseModel?.provider || '').trim()
  const model = String(browseModel?.model || '').trim()
  if (!sessionId || !provider || !model) return { attempted: false, ok: false, note: '未指定或无活跃会话' }
  const controller = ctx.get?.('sessionController') ?? ctx.sessionController
  if (!controller) return { attempted: false, ok: false, note: 'sessionController 服务不可用' }
  if (typeof controller.selectModel !== 'function') {
    return { attempted: false, ok: false, note: '当前 DSH 版本未暴露 sessionController.selectModel' }
  }
  try {
    const req = { sessionId, provider, model }
    if (browseModel?.reasoningEffort) req.reasoningEffort = String(browseModel.reasoningEffort)
    await controller.selectModel(req)
    return { attempted: true, ok: true, note: `已同步到当前鲸鱼会话（${provider}/${model}）` }
  } catch (e) {
    return { attempted: true, ok: false, note: `当前会话即时切换失败（下次唤醒仍会自动应用）：${String(e?.message || e).slice(0, 120)}` }
  }
}
