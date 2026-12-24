// 纯只读一页式运行现状聚合（零副作用、不发网络请求、不打印任何敏感凭证）
// 用法: node bili.mjs status-summary [--json]
import fs from 'node:fs'
import path from 'node:path'
import { HOME, dshPath } from '../lib/paths.mjs'
import { config } from '../lib/config.mjs'
import { readNightConfig } from '../lib/night-config.mjs'
import { readSchedulerHealth } from '../../lib/scheduler-health.js'
import { deliveryStatus } from '../../lib/delivery-state.js'
import { lifeStore } from '../lib/life-runtime.mjs'

const asJson = process.argv.includes('--json')

function safe(fn) {
  try {
    return fn()
  } catch (e) {
    return { error: String(e?.message || e) }
  }
}

function localDay(d = new Date()) {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function fmtLocal(ms) {
  if (!ms) return null
  const d = new Date(ms)
  if (Number.isNaN(d.getTime())) return String(ms)
  const pad = n => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

const nowMs = Date.now()
const today = localDay(new Date(nowMs))

const cfg = safe(() => config())
const cfgSummary = cfg?.error ? cfg : {
  paused: Boolean(cfg.life?.paused),
  pipeline: cfg.pipeline ?? null,
  shareEnabled: Boolean(cfg.share?.enabled),
  diaryPush: cfg.diary?.push !== false,
  notifyType: cfg.notify?.type ?? 'none',
  risk: cfg.risk ? {
    readHourly: cfg.risk.readHourly,
    readDaily: cfg.risk.readDaily,
    writeHourly: cfg.risk.writeHourly,
    writeDaily: cfg.risk.writeDaily,
  } : null,
}

const scheduler = safe(() => {
  const h = readSchedulerHealth(dshPath())
  if (!h) return { status: 'missing' }
  return {
    status: h.status ?? 'unknown',
    pid: h.pid ?? null,
    instance: h.instanceId ? String(h.instanceId).slice(0, 8) : null,
    startedAt: fmtLocal(h.startedAt),
    lastTickAt: fmtLocal(h.lastTickAt),
    activeRun: h.activeRun ?? null,
    lastReason: h.lastReason ?? null,
    lastError: h.lastError ?? null,
    recentCount: Array.isArray(h.recent) ? h.recent.length : 0,
  }
})

const night = safe(() => {
  const stateFile = dshPath('whale-night.json')
  const st = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {}
  const nc = readNightConfig()
  return {
    date: st.date ?? null,
    action: st.action ?? null,
    atText: st.atText ?? null,
    window: st.window ?? null,
    fired: Boolean(st.fired),
    wakes: st.wakes ?? 0,
    maxWakesPerDay: nc?.maxWakesPerDay ?? null,
    usedCount: st.usedCount ?? {},
    skippedWindows: st.skippedWindows ?? [],
  }
})

const delivery = safe(() => {
  const d = deliveryStatus(dshPath())
  return d ?? null
})

const quota = safe(() => {
  const qFile = path.join(HOME, '.bili-ai', 'quota.json')
  let raw = { log: [] }
  let corrupt = false
  if (fs.existsSync(qFile)) {
    try { raw = JSON.parse(fs.readFileSync(qFile, 'utf8')) } catch { corrupt = true }
  }
  const log = Array.isArray(raw.log) ? raw.log : []
  const todayLog = log.filter(x => String(x?.at || '').startsWith(today) || localDay(new Date(x?.at || 0)) === today)
  const shareUsed = todayLog.filter(x => x?.type === 'share' || x?.kind === 'share').length
  const autoUsed = todayLog.length - shareUsed
  return {
    corrupt,
    dailyLimit: cfg?.quota?.daily ?? 2,
    shareDailyLimit: cfg?.quota?.shareDaily ?? 3,
    todayAutoUsed: autoUsed,
    todayShareUsed: shareUsed,
    todayTotalUsed: todayLog.length,
    recent: log.slice(-3).map(x => ({ at: x?.at ?? null, type: x?.type ?? x?.kind ?? null, target: x?.target ?? null })),
  }
})

const store = safe(() => (cfg?.error ? lifeStore() : lifeStore(cfg)))

const diary = safe(() => {
  if (store?.error) return store
  const d = store.diaryStatus()
  return {
    enabled: Boolean(d.enabled),
    daily: d.daily ?? null,
    cursors: d.cursors ?? null,
    lastPush: d.lastPush ?? null,
    jobs: Array.isArray(d.jobs) ? d.jobs.map(j => ({
      scope: j.scope,
      status: j.status,
      attempt: j.attempt,
      lastError: j.lastError ?? null,
    })) : [],
  }
})

const affect = safe(() => {
  if (store?.error) return store
  const a = store.affectStatus()
  return a ?? null
})

const life = safe(() => {
  if (store?.error) return store
  const s = store.status()
  return {
    paused: Boolean(s?.paused ?? s?.settings?.paused),
    activeThreads: Array.isArray(s?.threads) ? s.threads.length : (s?.activeThreads ?? null),
    pendingProposals: Array.isArray(s?.proposals) ? s.proposals.length : (s?.pendingProposals ?? null),
  }
})

const summary = {
  now: fmtLocal(nowMs),
  scheduler,
  night,
  quota,
  diary,
  affect,
  life,
  delivery,
  config: cfgSummary,
}

if (asJson) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  const lines = [
    `=== 鲸鱼运行现状 (${summary.now}) ===`,
    `调度器: status=${scheduler.status ?? scheduler.error} | pid=${scheduler.pid ?? '-'} | inst=${scheduler.instance ?? '-'} | lastTick=${scheduler.lastTickAt ?? '-'} | lastReason=${scheduler.lastReason ?? '-'}${scheduler.lastError ? ` | err=${scheduler.lastError}` : ''}`,
    `生物钟: action=${night.action ?? night.error} | next=${night.atText ?? '-'} (${night.window ?? '-'}) | fired=${night.fired} | wakes=${night.wakes}/${night.maxWakesPerDay ?? '-'}`,
    `配额(${today}): auto=${quota.todayAutoUsed ?? '?'}/${quota.dailyLimit ?? '?'} | share=${quota.todayShareUsed ?? '?'}/${quota.shareDailyLimit ?? '?'}${quota.corrupt ? ' | ⚠ quota.json 损坏' : ''}`,
    `日记: enabled=${diary.enabled ?? diary.error} | daily=${JSON.stringify(diary.daily ?? {})} | jobs=${JSON.stringify(diary.jobs ?? [])}`,
    `情绪/分享: ${affect?.error ? affect.error : JSON.stringify(affect)}`,
    `配置摘要: paused=${cfgSummary.paused} | shareEnabled=${cfgSummary.shareEnabled} | diaryPush=${cfgSummary.diaryPush}(${cfgSummary.notifyType}) | pipeline=${JSON.stringify(cfgSummary.pipeline)}`,
  ]
  console.log(lines.join('\n'))
}
