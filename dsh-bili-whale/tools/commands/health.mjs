// 账号安全线：status 看现状 / recheck 复查到点的评论 / release --go 本人放行 / list 最近评论
import fs from 'node:fs'
import { config } from '../lib/config.mjs'
import { credentialsPath } from '../lib/paths.mjs'
import { guardedFetch } from '../lib/traffic.mjs'
import { exactJson } from '../lib/json-exact.mjs'
import { createHealthStore, recheckDue, RESULT_ZH } from '../lib/account-health.mjs'

const [cmd = 'status', ...rest] = process.argv.slice(2), JSON_OUT = rest.includes('--json') || cmd === '--json'
const store = createHealthStore({ cfg: config({ fresh: true }) })
const print = (o, text) => console.log(JSON_OUT ? JSON.stringify(o) : text)
try {
  if (cmd === 'status' || cmd === '--json') {
    const s = store.status()
    print(s, [`能不能发：${s.gate.ok ? '能' : '不能'}（${s.gate.reason}）`, `今天已发 ${s.today.comments} / ${s.stage === 'normal' ? s.level.daily : 1} 条评论，回复 ${s.today.replies} 条`,
      `确认可见 ${s.level.visible} / ${s.level.judged} 条`].join('\n'))
  } else if (cmd === 'recheck') {
    let cred = {}
    try { cred = JSON.parse(fs.readFileSync(credentialsPath, 'utf8')) } catch {}
    const headers = { 'user-agent': 'Mozilla/5.0', ...(cred.sessdata ? { cookie: `SESSDATA=${cred.sessdata}; bili_jct=${cred.bili_jct}; buvid3=${cred.buvid3 ?? ''}` } : {}) }
    const r = await recheckDue(store, { transport: guardedFetch, headers, json: exactJson })
    print({ ...r, status: store.status() }, `复查了 ${r.checked} 条：${Object.values(r.results).map(x => RESULT_ZH[x]).join('、') || '没有到点的'}${r.limited ? '（B 站限流，剩下的稍后再查）' : ''}`)
  } else if (cmd === 'release') {
    if (!rest.includes('--go')) { console.error('放行会从试发重新开始。确认由本人决定后加 --go。'); process.exit(2) }
    store.release(); print(store.status(), '已放行，下一条按试发处理')
  } else if (cmd === 'list') {
    const list = store.read().comments.slice(-20).reverse()
    print(list, list.map(c => `${new Date(c.at).toLocaleString('zh-CN')} ${RESULT_ZH[c.result] ?? '等复查'} 赞${c.like ?? '-'} 回${c.replies ?? '-'}  ${c.text.slice(0, 50)}`).join('\n') || '还没有记录')
  } else { console.error('用法: health status | recheck | list | release --go  [--json]'); process.exit(2) }
} catch (e) { print({ ok: false, error: e.message }, '出错：' + e.message); process.exit(1) }
