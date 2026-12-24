// node --test test/*.test.mjs   在临时目录里跑真实服务端，不碰真实设置，不联网
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-side-')), dsh = path.join(home, '.dsh')
fs.mkdirSync(path.join(dsh, 'plugins'), { recursive: true }); fs.mkdirSync(path.join(home, '.bili-ai'))
fs.symlinkSync(fileURLToPath(new URL('../../dsh-bili-whale', import.meta.url)), path.join(dsh, 'plugins', 'dsh-bili-whale'))
Object.assign(process.env, { HOME: home, USERPROFILE: home, DSH_HOME: dsh })
const cfgFile = path.join(dsh, 'bili-whale.config.json'), cfg = () => JSON.parse(fs.readFileSync(cfgFile, 'utf8'))
fs.writeFileSync(cfgFile, JSON.stringify({ self: { mid: '1', name: '甲' }, owner: { mid: '2' }, life: { paused: true, commentPaused: true, cooldownMinutes: 60 }, keep: { me: 1 }, risk: { writeDaily: 20 } }))
fs.writeFileSync(path.join(home, '.bili-ai', 'credentials.json'), JSON.stringify({ sessdata: 'SECRET_COOKIE', bili_jct: 'SECRET_JCT' }))

const { default: plugin } = await import('../lib/index.js')
const { healthStore } = await import('../lib/data.js')
const routes = new Map(); let admit = {}
plugin.apply({ get: () => ({ admit: () => admit }), webServer: { register: r => { routes.set(r.path, r.handler); return () => {} } }, effect() {} })
async function call(name, body, host = '127.0.0.1:1') {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))])
  Object.assign(req, { method: body === undefined ? 'GET' : 'POST', url: '/whale-comments/api/' + name, headers: { host } })
  let code = 0, text = ''
  await routes.get('/whale-comments/api/' + name)(req, { writeHead: c => { code = c }, end: t => { text = t ?? '' }, set statusCode(c) { code = c } })
  return { code, text, data: text ? JSON.parse(text) : null }
}
test('读状态：不带出 cookie', async () => { const r = await call('state'); assert.equal(r.code, 200); assert.equal(r.data.account.loggedIn, true); assert.ok(!r.text.includes('SECRET')) })
test('外部来源和未放行的请求被拒', async () => { assert.equal((await call('state', undefined, 'evil.example')).code, 403); admit = { rejection: 401 }; assert.equal((await call('switch', { comment: true })).code, 401); admit = {}; assert.equal(cfg().life.commentPaused, true) })
test('打开自动评论会一起打开刷片，其他设置不动', async () => {
  const r = await call('switch', { comment: true }); assert.equal(r.code, 200, r.text)
  assert.deepEqual([cfg().life.paused, cfg().life.commentPaused, cfg().life.cooldownMinutes, cfg().keep.me], [false, false, 60, 1]); assert.equal(r.data.health.gate.state, 'trial')
})
test('只关评论，刷片继续', async () => { const r = await call('switch', { comment: false }); assert.deepEqual(r.data.switches, { browse: true, comment: false }) })
test('上限会夹在安全范围里', async () => { await call('limits', { maxDaily: 99, likeDaily: 5 }); assert.equal(cfg().safety.maxDaily, 12); assert.deepEqual(cfg().risk, { writeDaily: 20, likeDaily: 5 }) })
test('停发后点放行，回到试发', async () => {
  await call('switch', { comment: true }); (await healthStore()).stop('测试')
  assert.equal((await call('state')).data.health.gate.state, 'stopped'); assert.equal((await call('release', {})).data.health.gate.state, 'trial')
})
test('试写只收 BV 号；写评模型地址必须是 https', async () => {
  assert.equal((await call('try', { bvid: 'x; rm -rf' })).code, 400); assert.equal((await call('models', { writer: { model: 'm', baseUrl: 'http://a' } })).code, 400)
})
