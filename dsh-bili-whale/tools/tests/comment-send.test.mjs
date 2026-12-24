// 真的运行 comment 命令，但网络换成假的 B 站、目录换成临时目录
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { accountKey, HOUR } from '../lib/account-health.mjs'

const CMD = fileURLToPath(new URL('../commands/comment.mjs', import.meta.url)), BV = 'BV1xx411c7mD'
function run({ self = '1', paused = false, addCode = 0, args = ['--go'], text = '那只碗后来到底归谁了', history = null, timeout = 15000 } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-send-')), dsh = path.join(home, '.dsh')
  fs.mkdirSync(path.join(home, '.bili-ai')); fs.mkdirSync(dsh)
  fs.writeFileSync(path.join(home, '.bili-ai', 'credentials.json'), JSON.stringify({ sessdata: 'fake', bili_jct: 'fake', buvid3: 'fake' }))
  fs.writeFileSync(path.join(dsh, 'bili-whale.config.json'), JSON.stringify({ self: { mid: self }, owner: { mid: '2' }, life: { commentPaused: paused }, commentWriter: { enabled: true, enforce: true, model: 'm' } }))
  fs.writeFileSync(path.join(home, '.bili-ai', 'writer-drafts.json'), JSON.stringify({ items: [{ at: Date.now(), bvid: BV, text: '那只碗后来到底归谁了', title: '猫和碗', angle: '提问' }] }))
  if (history) { fs.mkdirSync(path.join(dsh, 'whale-health')); fs.writeFileSync(path.join(dsh, 'whale-health', accountKey({ self: { mid: self }, owner: { mid: '2' } }) + '.json'), JSON.stringify(history)) }
  const mock = path.join(home, 'mock.mjs'), log = path.join(home, 'sent.log')
  fs.writeFileSync(mock, `import fs from 'node:fs'
globalThis.fetch = async (u, o = {}) => { const p = new URL(String(u)).pathname; let b = { code: -404 }
 if (p === '/x/web-interface/nav') b = { code: 0, data: { isLogin: true, mid: 1, uname: 'x', wbi_img: null } }
 if (p === '/x/web-interface/view') b = { code: 0, data: { aid: 9, title: '猫和碗' } }
 if (p === '/x/v2/reply/add') { fs.appendFileSync(${JSON.stringify(log)}, 'sent\\n'); b = { code: ${addCode}, data: { rpid: 777 } } }
 return new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } }) }`)
  const r = spawnSync(process.execPath, ['--import', mock, CMD, '--oid', '9', '--bvid', BV, '--message', text, ...args], { encoding: 'utf8', timeout,
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, DSH_HOME: dsh, BILI_TRAFFIC_TEST: '1', NODE_TEST_CONTEXT: 'child' } })
  const dir = path.join(dsh, 'whale-health'), f = fs.existsSync(dir) && fs.readdirSync(dir).find(x => x.endsWith('.json'))
  return { code: r.status, out: r.stdout + r.stderr, sent: fs.existsSync(log), health: f ? JSON.parse(fs.readFileSync(path.join(dir, f))) : null }
}
test('可以发：发 1 次并记进安全账本', () => {
  const r = run(); assert.equal(r.code, 0, r.out); assert.equal(r.sent, true)
  assert.deepEqual([r.health.comments.length, r.health.comments[0].rpid, r.health.comments[0].title, r.health.comments[0].angle], [1, '777', '猫和碗', '提问'])
})
test('自动评论没打开：--force 也发不出去', () => { const r = run({ paused: true, args: ['--go', '--force'] }); assert.equal(r.code, 3, r.out); assert.equal(r.sent, false) })
test('登录的号和设置不一致：不发', () => { const r = run({ self: '5' }); assert.equal(r.code, 4, r.out); assert.equal(r.sent, false) })
test('不是写评模型挑中的原文：不发', () => { const r = run({ text: '这只碗看着有点年头了' }); assert.equal(r.code, 4, r.out); assert.equal(r.sent, false) })
test('平台说账号封停：立即停发', () => { const r = run({ addCode: -102 }); assert.notEqual(r.code, 0); assert.equal(r.health.stop.code, '-102') })
test('同一轮的下一条：差几秒间隔就原地等够再发', () => {
  const now = Date.now(), old = { rpid: '1', oid: '8', text: 'a', kind: 'comment', at: now - 5 * HOUR, checks: [{ at: now - HOUR, result: 'visible' }], result: 'visible' }
  const book = ago => ({ schema: 1, enteredAt: now - 6 * HOUR, stop: null, stops: [], comments: [old, { rpid: '2', oid: '7', text: 'b', kind: 'comment', at: now - ago, checks: [], result: null }] })
  const a = run({ history: book(5 * 60000 - 6000), timeout: 30000 }); assert.equal(a.code, 0, a.out); assert.equal(a.sent, true); assert.match(a.out, /再等/)
  assert.ok(a.health.comments[2].at - a.health.comments[1].at >= 5 * 60000)
})
