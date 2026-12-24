// 真的运行 debrief 命令，网络换成假的 B 站：看完要留下“看过”的记录，点赞和写评都靠它
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const CMD = fileURLToPath(new URL('../commands/debrief.mjs', import.meta.url)), BV = 'BV1xx411c7mD'
test('看视频：能跑完，并记下看过', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'whale-read-')), dsh = path.join(home, '.dsh')
  fs.mkdirSync(path.join(home, '.bili-ai')); fs.mkdirSync(dsh)
  fs.writeFileSync(path.join(home, '.bili-ai', 'credentials.json'), JSON.stringify({ sessdata: 'fake', bili_jct: 'fake', buvid3: 'fake' }))
  fs.writeFileSync(path.join(dsh, 'bili-whale.config.json'), JSON.stringify({ self: { mid: '1' }, owner: { mid: '2' } }))
  const mock = path.join(home, 'mock.mjs'), log = path.join(home, 'urls.log')
  fs.writeFileSync(mock, `import fs from 'node:fs'
globalThis.fetch = async (u) => { const p = new URL(String(u)).pathname; fs.appendFileSync(${JSON.stringify(log)}, p + '\\n'); let b = { code: -404, message: 'none', data: null }
 if (p === '/x/web-interface/nav') b = { code: 0, data: { isLogin: true, mid: 1, uname: 'x', wbi_img: { img_url: 'https://i/' + 'a'.repeat(32) + '.png', sub_url: 'https://i/' + 'b'.repeat(32) + '.png' } } }
 if (p.startsWith('/x/web-interface/') && p.endsWith('/view')) b = { code: 0, data: { aid: 9, bvid: '${BV}', cid: 8, title: '猫和碗', desc: '', duration: 90, pubdate: 1700000000, owner: { mid: 3, name: 'up' }, stat: {}, pages: [{ cid: 8, page: 1, duration: 90, part: '' }] } }
 return new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } }) }`)
  const r = spawnSync(process.execPath, ['--import', mock, CMD, BV, '--no-frames', '--json'], { encoding: 'utf8', timeout: 20000,
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, DSH_HOME: dsh, BILI_TRAFFIC_TEST: '1', NODE_TEST_CONTEXT: 'child' } })
  assert.equal(r.status, 0, r.stderr); assert.equal(JSON.parse(r.stdout).meta.title, '猫和碗')
  const life = path.join(dsh, 'whale-life'), all = fs.readdirSync(life, { recursive: true }).filter(f => f.endsWith('state.json')).map(f => fs.readFileSync(path.join(life, f), 'utf8')).join('')
  assert.match(all, /"video-read"/); assert.ok(!/heartbeat|history\/report/.test(fs.readFileSync(log, 'utf8')))   // 不伪造播放记录
})
