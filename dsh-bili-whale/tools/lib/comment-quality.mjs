// comment-quality.mjs：公开评论的确定性底线。只拦“一定不该发”的，好不好笑交给写评模型自己挑。
// 1) 直角引号和破折号  2) 和近期评论太像  3) 总结腔  4) 编造亲身经历  5) 求赞引流  6) 太长
// 不限制比喻、转折词和句式：禁掉以后只剩平铺直叙。
import fs from 'node:fs'
import path from 'node:path'
import { HOME } from './paths.mjs'
import { fingerprint } from './life-store.mjs'

const FORBIDDEN_PUNCT = /[「」『』—]/g
const ECHO_THRESHOLD = 0.55
const MAX_CHARS = 110
const ANTITHESIS_RE = /(?:从来|往往|其实|根本|真的)?不是[^。！？.!?]{2,20}而是|与其说[^。！？.!?]{2,20}不如说/
const PREACHY_RE = /普通人最该关心|归根结底|本质上是|真正的问题在于|挺能说明[^，。！？,.!?]{0,12}的处境|背后折射出/
// 鲸鱼没有生活经历，说了就是编的；“要是我 / 换我”这类假设不拦
export const FAKE_LIFE_RE = /我(?:妈|爸|爷爷|奶奶|姥姥|外婆|外公|哥|姐|弟|妹|老婆|老公|对象|女朋友|男朋友|同事|室友|同学|老板|领导|家孩子|儿子|女儿)|我(?:上次|上周|昨天|昨晚|前几天|前两天|当年|那年|小时候|小学|初中|高中|大学|上班|公司)/
const BEG_RE = /求赞|求关注|点个赞|互关|私信我|加我|看我主页|主页有|关注我/

const normalize = (s) => String(s ?? '').replace(/\s+/g, ' ').trim()
const len = (s) => Array.from(normalize(s)).length

function bigrams(s) {
  const a = Array.from(normalize(s).replace(/[\s，。！？、,.!?~～()（）\[\]“”"「」『』—]/g, ''))
  const out = new Set()
  for (let i = 0; i < a.length - 1; i++) out.add(a[i] + a[i + 1])
  return out
}

function dice(a, b) {
  const A = bigrams(a), B = bigrams(b)
  if (!A.size || !B.size) return 0
  let hit = 0
  for (const g of A) if (B.has(g)) hit++
  return (2 * hit) / (A.size + B.size)
}

export function recentSentTexts(limit = 10) {
  try {
    const cfg = JSON.parse(fs.readFileSync(path.join(HOME, '.dsh', 'bili-whale.config.json'), 'utf8'))
    const key = fingerprint(String(cfg.self?.mid ?? '') + '|' + String(cfg.owner?.mid ?? '')).slice(0, 24)
    const st = JSON.parse(fs.readFileSync(path.join(HOME, '.dsh', 'whale-life', key, 'state.json'), 'utf8'))
    return (st.events || []).filter((e) => e.kind === 'sent').slice(-limit).map((e) => String(e.text ?? ''))
  } catch {
    return []
  }
}

export function lintComment(text, { recent = [], mode = 'enforce' } = {}) {
  const t = normalize(text)
  const characters = len(t)
  const signals = []
  const notes = []
  const metrics = { characters, maxDice: 0, forbiddenPunct: [] }

  if (mode === 'off') return { ok: true, signals, notes, metrics }

  // 1) 非大陆译制/AI 标点底线：只拦 「」『』—，放开其余日常标点与数字
  const badPunct = [...new Set(t.match(FORBIDDEN_PUNCT) || [])]
  metrics.forbiddenPunct = badPunct
  if (badPunct.length) {
    signals.push('punct:forbidden')
    notes.push('[硬] 含有非大陆日常标点（' + badPunct.join(' ') + '），去掉直角引号或破折号。')
  }

  // 2) 复读防线：避免近期评论高度撞车或触发平台重复拦截
  let maxDice = 0
  for (const r of recent) maxDice = Math.max(maxDice, dice(t, r))
  metrics.maxDice = Math.round(maxDice * 100) / 100
  if (maxDice >= ECHO_THRESHOLD) {
    signals.push('form:echo')
    notes.push('[硬] 跟最近某条评论相似度 ' + metrics.maxDice + '，换个说法别复读。')
  }

  // 3) 总结腔、编造经历、求赞引流
  if (ANTITHESIS_RE.test(t)) {
    signals.push('style:antithesis')
    notes.push('[硬] 含对称金句体（不是…而是… / 与其说…不如说…），改成普通观众大白话。')
  }
  if (PREACHY_RE.test(t)) {
    signals.push('style:preachy')
    notes.push('[硬] 含上帝视角说教词（普通人最该关心/归根结底/本质上是等），去掉道理总结，直接说感受。')
  }
  const fake = t.match(FAKE_LIFE_RE)
  if (fake) {
    signals.push('fact:fake-life')
    notes.push('[硬] 出现编造的个人经历（' + fake[0] + '），改成假设或直接说视频里的事。')
  }
  if (BEG_RE.test(t) || /https?:\/\/|www\./i.test(t)) {
    signals.push('style:promo')
    notes.push('[硬] 像求赞或引流，去掉。')
  }

  // 4) 长度上限：避免漂成小作文
  if (characters > MAX_CHARS) {
    signals.push('length:too-long')
    notes.push(`[硬] 字数 ${characters} 超过上限 ${MAX_CHARS}，精简成随口一两句。`)
  }

  const ok = mode !== 'enforce' ? true : signals.length === 0
  return { ok, signals, notes, metrics }
}

export function lintMessage(result) {
  return result.notes.join('\n')
}
