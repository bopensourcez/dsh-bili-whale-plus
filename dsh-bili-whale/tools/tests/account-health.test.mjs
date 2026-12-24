// node --test "tools/tests/*.test.mjs"   全部用临时目录和假时间，不联网、不碰真实账本
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHealthStore, recheckDue, classify, HOUR, DAY } from '../lib/account-health.mjs'
import { lintComment } from '../lib/comment-quality.mjs'
import { generatePublicComment, parseCandidates, parseVerdict } from '../lib/comment-writer.mjs'
import { createTrafficGuard } from '../lib/traffic.mjs'

const T0 = new Date('2026-12-24T09:00:00+08:00').getTime()
function setup(over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-health-')), clock = { t: T0 }
  const cfg = { self: { mid: '1' }, owner: { mid: '2' }, life: { commentPaused: false }, ...over }
  const store = createHealthStore({ cfg, dir, now: () => clock.t })
  let n = 0
  const send = (kind = 'comment') => { const rpid = String(++n); store.recordSent({ rpid, oid: '9', bvid: 'BV1xx411c7mD', text: 't' + n, kind, root: kind === 'reply' ? '5' : '' }); return rpid }
  const pass = () => { const id = send(); clock.t += 3 * HOUR; store.recordCheck(id, { result: 'visible', like: 0, replies: 0 }); return id }
  return { dir, clock, cfg, store, send, pass }
}

test('没登录、没打开时不发', () => {
  assert.equal(setup({ self: {} }).store.gate().state, 'login')
  assert.equal(setup({ life: { commentPaused: true } }).store.gate().state, 'off')
  assert.equal(setup({ life: { paused: true, commentPaused: false } }).store.gate().state, 'off')
})
test('试发：只放 1 条，1 小时可见不算通过，3 小时仍可见才放开', () => {
  const { clock, store, send } = setup()
  assert.equal(store.gate().state, 'trial')
  assert.equal(store.gate({ kind: 'reply' }).ok, false)
  const id = send(); clock.t += HOUR
  store.recordCheck(id, { result: 'visible' })
  assert.equal(store.gate().state, 'trial-wait')
  clock.t += 2 * HOUR; store.recordCheck(id, { result: 'visible' })
  assert.deepEqual([store.gate().ok, store.gate().state], [true, 'normal'])
})
test('试发被折叠：立即停，本人放行后重新试发', () => {
  const { clock, store, send } = setup()
  const id = send(); clock.t += HOUR; store.recordCheck(id, { result: 'folded' })
  assert.equal(store.gate().state, 'stopped')
  clock.t += 10 * DAY; assert.equal(store.gate().state, 'stopped', '时间过去不会自己放行')
  store.release(); assert.equal(store.gate().state, 'trial')
})
test('试发落在关了评论区的视频：换一条再试，一天最多 2 次', () => {
  const { clock, store, send } = setup()
  for (const want of ['trial', 'daily']) { const id = send(); clock.t += 2 * HOUR; store.recordCheck(id, { result: 'closed' }); assert.equal(store.gate().state, want) }
})
test('试发一整天查不清：可以换一条', () => {
  const { clock, store, send } = setup()
  const id = send(); clock.t += 5 * HOUR; store.recordCheck(id, { result: 'unknown' })
  assert.equal(store.gate().state, 'trial-wait')
  clock.t += 20 * HOUR; assert.equal(store.gate().state, 'trial')
})
test('放开后：一轮最多 3 条，中间隔 5 分钟，前面的没查清就不开下一轮', () => {
  const { clock, store, send, pass } = setup(); pass()
  assert.deepEqual([store.gate().ok, store.gate().room], [true, 3])
  const ids = [send()]; assert.deepEqual([store.gate().state, store.gate().wait, store.gate().room], ['gap', true, 2])
  for (let i = 0; i < 2; i++) { clock.t += 6 * 60000; assert.equal(store.gate().ok, true); ids.push(send()) }
  clock.t += 6 * 60000; assert.equal(store.gate().state, 'round')
  clock.t += 2 * HOUR; assert.equal(store.gate().state, 'checking')
  for (const id of ids) store.recordCheck(id, { result: 'visible' })
  assert.deepEqual([store.gate().ok, store.gate().room], [true, 3])
})
test('间隔设得很长时不原地干等', () => {
  const { store, send, pass } = setup({ life: {}, safety: { gapMinutes: 60 } }); pass(); send()
  assert.deepEqual([store.gate().state, store.gate().wait], ['gap', false])
})
test('按现在的作息跑一天：试发当天 10 条，之后每天 12 条，不超过上限', () => {
  const { clock, store, send } = setup(), perDay = []
  const tick = until => { while (clock.t < until) { clock.t += 60000; for (const c of store.due(6)) store.recordCheck(c.rpid, { result: 'visible' }) } }
  for (let d = 0; d < 3; d++) {
    let n = 0
    for (const at of [13.8, 18.5, 21.2, 22.3]) {
      tick(new Date('2026-12-24T00:00:00+08:00').getTime() + d * DAY + at * HOUR)
      const room = store.gate().ok ? store.gate().room : 0      // 醒来时提示里写的目标条数
      for (let i = 0, sent = 0; i < 6 && sent < room; i++) { if (store.gate().ok) { send(); n++; sent++ } tick(clock.t + 6 * 60000) }
    }
    perDay.push(n)
  }
  assert.deepEqual(perDay, [10, 12, 12])
})
test('连续 3 条不可见才停；中间有一条可见、评论区关闭、没查清都不误停', () => {
  const { clock, store, send, pass } = setup(); pass()
  const run = r => { clock.t += DAY; const id = send(); clock.t += HOUR; store.recordCheck(id, { result: r }) }
  run('folded'); run('folded'); run('visible'); run('folded'); run('closed'); run('unknown'); run('deleted')
  assert.notEqual(store.gate().state, 'stopped')
  run('folded'); assert.equal(store.gate().state, 'stopped')
})
test('先可见后被折叠也算数', () => {
  const { clock, store, send, pass } = setup(); pass()
  const ids = [1, 2, 3].map(() => { clock.t += DAY; const id = send(); clock.t += HOUR; store.recordCheck(id, { result: 'visible' }); return id })
  for (const id of ids) store.recordCheck(id, { result: 'folded' })
  assert.equal(store.gate().state, 'stopped')
})
test('封禁、禁言、验证码立即停；被单个 UP 拉黑不停', () => {
  for (const code of [-102, 137014, 12015]) { const { store } = setup(); store.recordRejected(code); assert.equal(store.gate().state, 'stopped') }
  const { store } = setup(); store.recordRejected(12035); assert.equal(store.gate().ok, true)
})
test('每天条数按设置来，最多 12', () => {
  assert.equal(setup().store.level().daily, 12); assert.equal(setup({ safety: { maxDaily: 5 } }).store.level().daily, 5)
  assert.equal(setup({ safety: { maxDaily: 99, perRound: 9, gapMinutes: 0 } }).store.safety.maxDaily, 12)
})
test('账本损坏：不发，也不覆盖', () => {
  const { store, cfg, dir } = setup(); store.recordSent({ rpid: '1', oid: '9', text: 'x' })
  fs.writeFileSync(store.file, '{broken'); assert.equal(createHealthStore({ cfg, dir }).gate().state, 'broken')
  assert.throws(() => store.release()); assert.equal(fs.readFileSync(store.file, 'utf8'), '{broken')
})
test('补录的历史评论只当参考，不影响试发', () => {
  const { clock, store, send } = setup()
  store.importHistory([{ rpid: 'h1', at: T0 - DAY, text: '旧', title: 'v', result: 'visible', like: 9, replies: 1, kind: 'comment' }, { rpid: 'h2', at: T0 - DAY, text: '冷', result: 'visible', like: 0, replies: 0 }])
  assert.equal(store.gate().state, 'trial'); assert.equal(store.due().length, 0); clock.t += 30 * DAY; send(); assert.equal(store.level().days, 0); assert.deepEqual(store.winners().map(w => w.text), ['旧'])
})
test('接口结果翻译', () => {
  const f = { rpid: 1 }
  assert.equal(classify({ code: 0, found: f }), 'visible')
  assert.equal(classify({ code: 12006 }, { code: 0, found: f }), 'folded')
  assert.equal(classify({ code: 12006 }, { code: 12006 }), 'deleted')
  assert.equal(classify({ code: 12006 }), 'unknown')
  assert.equal(classify({ code: 12002 }), 'closed'); assert.equal(classify({ code: -404 }), 'gone'); assert.equal(classify({ code: -352 }), 'unknown')
})
test('复查：匿名请求不带 cookie；遇到限流就收手且不记成不可见', async () => {
  const { clock, store, send } = setup(); const id = send(); clock.t += HOUR
  const seen = [], reply = body => ({ status: 200, json: async () => body })
  const r = await recheckDue(store, { headers: { cookie: 'c' }, transport: async (u, o) => { seen.push(!!o.headers.cookie); return seen.length === 1 ? reply({ code: 12006 }) : reply({ code: 0, data: { root: { rpid: Number(id) } } }) } })
  assert.deepEqual(seen, [false, true]); assert.equal(r.results[id], 'folded')
  const b = setup(); b.send(); b.clock.t += HOUR
  const l = await recheckDue(b.store, { headers: {}, transport: async () => reply({ code: -352 }) })
  assert.equal(l.limited, true); assert.equal(b.store.read().comments[0].result, null)
})
test('播放上报被请求层拦住', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-tr-')); let sent = 0
  const g = createTrafficGuard({ directory: dir, transport: async () => { sent++; return new Response('{}') } })
  await assert.rejects(g.fetch('https://api.bilibili.com/x/click-interface/web/heartbeat', { method: 'POST', body: 'a=1' }), /不上报播放/); assert.equal(sent, 0)
})
test('文字底线：放行联想和假设，拦编造经历和引流', () => {
  const ok = t => lintComment(t).ok
  assert.ok(ok('这猫盯着空碗的眼神，像刚看完这个月的工资条'))
  assert.ok(ok('要是换我站那儿排队，轮到第三圈就该开始数地砖了'))
  assert.ok(!ok('我大学那会儿也这样，天天踩着铃进教室')); assert.ok(!ok('我同事就是这么干的')); assert.ok(!ok('说得好，点个赞再走'))
})
test('写评：挑最高分；两轮都不够好就跳过', async () => {
  const mk = verdicts => { let i = 0; const seq = verdicts.flatMap(v => [JSON.stringify([{ angle: '联想', text: '这猫的眼神像刚看完工资条，' + '一句话不想说'.slice(0, 6) }, { angle: '提问', text: '那只碗后来到底归谁了' }]), JSON.stringify(v)])
    return async () => new Response(JSON.stringify({ choices: [{ message: { content: seq[i++] } }] })) }
  const base = { bvid: 'BV1xx411c7mD', context: '猫和碗', cfg: { commentWriter: { model: 'm', enabled: true } }, recent: [], winners: [], roundsDir: '/nonexistent', secretPath: path.join(setup().dir, 's.json'), draftsPath: path.join(setup().dir, 'd.json') }
  fs.writeFileSync(base.secretPath, '{"apiKey":"k"}')
  const a = await generatePublicComment({ ...base, fetchImpl: mk([{ best: 2, score: 8, why: '想接话' }]) }); assert.equal(a.text, '那只碗后来到底归谁了')
  const b = await generatePublicComment({ ...base, fetchImpl: mk([{ best: 1, score: 5, why: '平' }, { best: 1, score: 6, why: '还是平' }]) }); assert.equal(b.skipped, true)
  let sent = ''; const reply = mk([{ best: 2, score: 8, why: '想接话' }])
  await generatePublicComment({ ...base, winners: [{ title: '甲', text: '我上次也钓到过这么大的鱼', like: 99 }, { title: '乙', text: '这碗的磨损程度够写一本传记', like: 5 }], fetchImpl: async (u, o) => { sent ||= String(o.body); return reply() } })
  assert.ok(sent.includes('磨损程度够写一本传记')); assert.ok(!sent.includes('钓到过这么大的鱼'))   // 编过经历的旧评论不当范例
  assert.equal(parseCandidates('不是 json').length, 0); assert.equal(parseVerdict('{"best":9,"score":8}', 2), null)
})
