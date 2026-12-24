// 侧边栏要看的东西，全部从本地账本读，不联网。规则本身在引擎的 account-health.mjs，这里不重复实现。
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { CRED_FILE, DSH_HOME, ENGINE_DIR } from './paths.js'
import { readWhaleConfigRaw } from './models.js'

const engine = name => import(pathToFileURL(path.join(ENGINE_DIR, 'tools', 'lib', name)).href)
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return null } }
export const healthStore = async () => (await engine('account-health.mjs')).createHealthStore({ cfg: readWhaleConfigRaw(), dir: path.join(DSH_HOME, 'whale-health') })
export const safety = async input => (await engine('account-health.mjs')).safetyConfig(input)

let cache = { file: '', stamp: '', value: null }
/** 引擎的事件账本有几 MB，按修改时间缓存。 */
function readLife(key) {
  const file = key ? path.join(DSH_HOME, 'whale-life', key, 'state.json') : ''
  let st
  try { st = fs.statSync(file) } catch { return { sent: [], videos: new Map(), likes: [], reads: [], paused: false } }
  const stamp = st.mtimeMs + ':' + st.size
  if (cache.file === file && cache.stamp === stamp) return cache.value
  const raw = readJson(file) ?? {}, videos = new Map(), sent = [], likes = [], reads = []
  for (const e of raw.events ?? []) {
    if (e.kind === 'video-read' && e.target) {
      videos.set(e.target, { title: String(e.data?.title || String(e.text || '').split('\n')[0]).trim(), author: String(e.data?.authorName || '') })
      reads.push({ at: e.at, bvid: e.target })
    } else if (e.kind === 'sent' && e.channel === 'comment' && e.receipt) sent.push(e)
    else if (e.kind === 'activity-result' && e.data?.action === 'like') likes.push({ at: e.at, bvid: e.data.bvid })
  }
  const value = { sent, videos, likes, reads, paused: raw.settings?.paused === true }
  cache = { file, stamp, value }
  return value
}

/** 两本账合一：引擎记“发过什么”，安全账本记“后来看不看得到”。 */
export function mergeComments(life, health) {
  const byId = new Map()
  for (const e of life.sent) {
    const [, , root] = String(e.thread ?? '').split(':')
    byId.set(String(e.receipt), { rpid: String(e.receipt), at: e.at, bvid: e.target || '', text: String(e.text ?? ''), kind: root && root !== 'top' ? 'reply' : 'comment', result: null, checks: [] })
  }
  for (const c of health) byId.set(c.rpid, { ...byId.get(c.rpid), rpid: c.rpid, at: c.at, bvid: c.bvid || byId.get(c.rpid)?.bvid || '', text: c.text, title: c.title, kind: c.kind ?? 'comment', angle: c.angle,
    result: c.result, checks: c.checks ?? [], like: c.like, replies: c.replies, tracked: !c.imported, done: c.done === true })
  return [...byId.values()].map(c => ({ ...c, title: c.title || life.videos.get(c.bvid)?.title || c.bvid, author: life.videos.get(c.bvid)?.author || '',
    link: /^BV[0-9A-Za-z]{10}$/.test(c.bvid) ? `https://www.bilibili.com/video/${c.bvid}/#reply${c.rpid}` : '' })).sort((a, b) => b.at - a.at)
}

export async function readState({ limit = 60 } = {}) {
  const cfg = readWhaleConfigRaw(), store = await healthStore()
  const loggedIn = Boolean(cfg.self?.mid && readJson(CRED_FILE)?.sessdata)
  const life = readLife(store.key), day0 = new Date().setHours(0, 0, 0, 0)
  const paused = cfg.life?.paused === true || life.paused, commentOn = cfg.life?.commentPaused !== true
  let health = null, comments = [], error = ''
  try { health = store.key ? store.status() : null; comments = mergeComments(life, store.key ? store.read().comments : []) }
  catch (e) { error = e.message }
  const night = readJson(path.join(DSH_HOME, 'whale-night.json')), sched = readJson(path.join(DSH_HOME, 'whale-scheduler.json'))
  const known = comments.filter(c => c.kind !== 'reply' && c.result && c.result !== 'unknown')
  return {
    ok: true, now: Date.now(), error,
    account: { loggedIn, name: String(cfg.self?.name ?? '') },
    switches: { browse: !paused, comment: commentOn },
    health,
    today: { reads: new Set(life.reads.filter(r => r.at >= day0).map(r => r.bvid)).size, likes: life.likes.filter(l => l.at >= day0).length, likeMax: Number(cfg.risk?.likeDaily ?? 10) },
    plan: night?.action === 'wake' && !night.fired && night.atMs > Date.now() ? { at: night.atMs } : null,
    schedulerSeenAt: sched?.lastTickAt ?? null,
    windows: (cfg.night?.windows ?? []).map(w => `${w.start}–${w.end}`),
    totals: { all: comments.length, judged: known.length, visible: known.filter(c => c.result === 'visible').length,
      likes: comments.reduce((n, c) => n + (Number(c.like) || 0), 0), replies: comments.reduce((n, c) => n + (Number(c.replies) || 0), 0) },
    strip: comments.filter(c => c.kind !== 'reply').slice(0, 40).reverse().map(c => ({ rpid: c.rpid, at: c.at, result: c.result, title: c.title })),
    comments: comments.slice(0, limit),
    best: [...comments].sort((a, b) => ((b.like || 0) + 2 * (b.replies || 0)) - ((a.like || 0) + 2 * (a.replies || 0))).filter(c => (c.like || 0) + (c.replies || 0) > 0).slice(0, 20),
    recentVideos: [...new Map(life.reads.slice(-60).reverse().map(r => [r.bvid, { bvid: r.bvid, title: life.videos.get(r.bvid)?.title || r.bvid }])).values()].slice(0, 12),
  }
}
