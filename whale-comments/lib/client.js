/** 鲸鱼侧边栏。所有规则和数据都来自服务端，这里只负责显示和按按钮。 */
window.__ModuleLoader__.load({
  id: '@local/whale-comments',
  factory(require) {
    const module = { exports: {} }
    const exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })
    const React = require('react')
    const { createElement: h, Fragment, useCallback, useEffect, useRef, useState } = React

    const PANEL_ID = 'whale-comments'
    const BASE = new URL('.', document.baseURI).pathname
    const STYLE_ID = 'whale-comments/style.css'

    const CSS = `
.wh{height:100%;overflow:auto;scrollbar-gutter:stable;box-sizing:border-box;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:22px}
body[data-ds-dark-theme] .wh{color-scheme:dark}
.wh *{box-sizing:border-box}
.wh button,.wh input,.wh select{font:inherit;color:inherit}
.wh-col{max-width:calc(820px + 2*clamp(20px,4vw,48px));margin:0 auto;padding:28px clamp(20px,4vw,48px) 64px}
[data-platform='darwin'] .wh-col{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.wh-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 16px;margin-bottom:20px}
.wh-head h1{margin:0;font-size:20px;line-height:28px;font-weight:500}
.wh-who{display:flex;align-items:center;gap:12px;color:var(--dsw-alias-label-secondary);font-size:13px;min-width:0}
.wh-who span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.wh-btn{height:32px;padding:0 14px;border-radius:var(--dsw-radius-md,10px);border:1px solid var(--dsw-alias-border-l3);background:transparent;cursor:pointer;font-size:13px;line-height:20px;white-space:nowrap;transition:background .12s}
.wh-btn:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wh-btn:disabled{opacity:.45;cursor:default}
.wh-btn.main{border-color:transparent;background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground,#fff)}
.wh-btn.main:hover:not(:disabled){background:var(--dsw-alias-button-primary-hover)}
.wh-btn.text{border:0;padding:0 8px;color:var(--dsw-alias-label-secondary)}
.wh :is(button,a,input,select):focus-visible,.wh-sw input:focus-visible+i{outline:2px solid var(--dsw-alias-button-info-fill);outline-offset:2px}

.wh-panel{border:1px solid var(--dsw-alias-border-l2);border-radius:14px;background:var(--dsw-alias-bg-layer-1)}
.wh-now{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px 32px;padding:22px 24px 20px}
.wh-say{display:flex;gap:12px}
.wh-dot{flex:none;width:10px;height:10px;margin-top:9px;border-radius:50%;background:var(--dsw-alias-state-idle-primary)}
.wh-dot.ok{background:var(--dsw-alias-state-success-primary)}.wh-dot.wait{background:var(--dsw-alias-state-warn-primary)}.wh-dot.bad{background:var(--dsw-alias-state-error-primary)}
.wh-say h2{margin:0;font-size:18px;line-height:28px;font-weight:500}
.wh-say p{margin:4px 0 0;color:var(--dsw-alias-label-secondary);max-width:46em;text-wrap:pretty}
.wh-say .wh-act{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
.wh-sws{display:flex;flex-direction:column;gap:14px;padding-top:3px}
.wh-sw{display:flex;align-items:center;justify-content:space-between;gap:16px;cursor:pointer;font-size:13px;white-space:nowrap}
.wh-sw input{position:absolute;opacity:0;pointer-events:none}
.wh-sw i{flex:none;width:34px;height:20px;border-radius:10px;background:var(--dsw-alias-border-l4);position:relative;transition:background .15s}
.wh-sw i::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgb(0 0 0/.25);transition:transform .15s}
.wh-sw input:checked+i{background:var(--dsw-alias-state-success-primary)}
.wh-sw input:checked+i::after{transform:translateX(14px)}
.wh-sw input:disabled+i{opacity:.45}
.wh-today{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px 24px;padding-top:16px;border-top:1px solid var(--dsw-alias-border-l1);font-size:13px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.wh-today b{font-weight:500;color:var(--dsw-alias-label-primary);margin-left:5px}

.wh-seen{margin-top:12px;padding:18px 24px 16px}
.wh-row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 16px}
.wh-row h3{margin:0;font-size:14px;font-weight:500}
.wh-sub{color:var(--dsw-alias-label-tertiary);font-size:13px}
.wh-bars{display:flex;align-items:flex-end;gap:3px;height:36px;margin:14px 0 10px}
.wh-bars i{flex:1 1 0;max-width:14px;height:100%;border-radius:3px;background:var(--dsw-alias-state-success-primary)}
.wh-bars i.folded{height:38%;background:var(--dsw-alias-state-error-primary)}
.wh-bars i.deleted{height:38%;background:transparent;border:1.5px solid var(--dsw-alias-state-error-primary)}
.wh-bars i.none{height:12%;background:var(--dsw-alias-border-l4)}
.wh-key{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary)}
.wh-key span::before{content:'';display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px;background:var(--dsw-alias-border-l4)}
.wh-key .v::before{background:var(--dsw-alias-state-success-primary)}.wh-key .f::before{background:var(--dsw-alias-state-error-primary)}.wh-key .d::before{background:transparent;border:1.5px solid var(--dsw-alias-state-error-primary)}

.wh-tabs{display:flex;flex-wrap:wrap;gap:4px;margin:28px 0 6px}
.wh-tabs button{height:30px;padding:0 12px;border:0;border-radius:var(--dsw-radius-sm,8px);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.wh-tabs button:hover{background:var(--dsw-alias-interactive-bg-hover)}
.wh-tabs button[aria-selected=true]{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}

.wh-list{list-style:none;margin:0;padding:0}
.wh-item{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px 24px;padding:16px 0;border-bottom:1px solid var(--dsw-alias-border-l1)}
.wh-text{margin:0;font-size:15px;line-height:24px;overflow-wrap:anywhere}
.wh-meta{grid-column:1;display:flex;gap:0 10px;min-width:0;font-size:13px;color:var(--dsw-alias-label-tertiary)}
.wh-meta span{flex:none;max-width:100%}
.wh-meta a{flex:0 1 auto;min-width:0;color:inherit;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wh-meta a:hover{color:var(--dsw-alias-label-primary);text-decoration:underline;text-underline-offset:3px}
.wh-side{grid-column:2;grid-row:1/span 2;display:flex;flex-direction:column;align-items:flex-end;gap:4px;font-size:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
.wh-res{color:var(--dsw-alias-label-tertiary)}
.wh-res.bad{color:var(--dsw-alias-state-error-primary)}
.wh-fb{color:var(--dsw-alias-label-primary);font-weight:500}
.wh-marks{display:flex;gap:4px;margin-top:2px}
.wh-marks i{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-border-l4)}
.wh-marks i.visible{background:var(--dsw-alias-state-success-primary)}.wh-marks i.folded,.wh-marks i.deleted{background:var(--dsw-alias-state-error-primary)}
.wh-empty{padding:40px 0;color:var(--dsw-alias-label-tertiary);max-width:42em}
.wh-quote{margin:0;padding-left:10px;border-left:2px solid var(--dsw-alias-border-l3);color:var(--dsw-alias-label-tertiary);font-size:13px}
.wh-more{margin-top:16px}

.wh-form{display:grid;gap:28px;padding-top:18px}
.wh-set h3{margin:0 0 2px;font-size:14px;font-weight:500}
.wh-set p{margin:0 0 12px;color:var(--dsw-alias-label-tertiary);font-size:13px;max-width:46em}
.wh-line{display:flex;flex-wrap:wrap;gap:8px}
.wh-in{height:36px;padding:0 12px;border:1px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md,10px);background:var(--dsw-alias-bg-layer-1);min-width:0;max-width:100%}
.wh-line .wh-in{flex:1 1 200px}
.wh-num{display:flex;flex-wrap:wrap;gap:12px 28px}
.wh-num label{display:flex;align-items:center;gap:10px;font-size:13px;color:var(--dsw-alias-label-secondary)}
.wh-num select{height:32px;padding:0 8px;border:1px solid var(--dsw-alias-border-l3);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.wh-pick{padding:18px 20px;margin-top:20px}
.wh-pick .wh-text{font-size:17px;line-height:28px}
.wh-cands{list-style:none;margin:14px 0 0;padding:0}
.wh-cands li{display:grid;grid-template-columns:7em minmax(0,1fr);gap:12px;padding:9px 0;color:var(--dsw-alias-label-secondary);border-top:1px solid var(--dsw-alias-border-l1)}
.wh-cands li span{color:var(--dsw-alias-label-tertiary);font-size:13px}
.wh-cands li.no{opacity:.55;text-decoration:line-through;text-decoration-thickness:1px}
.wh-note{margin:0 0 12px;padding:10px 14px;border-radius:10px;font-size:13px;background:var(--dsw-alias-interactive-bg-hover);display:flex;justify-content:space-between;gap:12px;align-items:center}
.wh-note.bad{background:var(--dsw-alias-interactive-bg-hover-danger);color:var(--dsw-alias-state-error-primary)}
.wh-note button{border:0;background:none;cursor:pointer;color:inherit;opacity:.7}

.wh-mask{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:20px;background:var(--dsw-alias-bg-mask-1)}
.wh-dlg{width:320px;max-width:100%;padding:24px;text-align:center;border-radius:16px;background:var(--dsw-alias-bg-layer-1);box-shadow:0 12px 40px rgb(0 0 0/.18)}
.wh-dlg h2{margin:0 0 6px;font-size:16px;line-height:24px;font-weight:500}
.wh-dlg p{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px;text-wrap:pretty}
.wh-qr{width:220px;height:220px;margin:18px auto;border-radius:12px;background:#fff;display:grid;place-items:center;color:#61666b;font-size:13px;overflow:hidden;border:1px solid var(--dsw-alias-border-l2)}
.wh-qr img{width:100%;height:100%;display:block}
.wh-dlg .wh-act{display:flex;justify-content:center;gap:8px;margin-top:16px}
@media (max-width:640px){.wh-now{grid-template-columns:minmax(0,1fr)}.wh-item{grid-template-columns:minmax(0,1fr)}.wh-side{grid-column:1;grid-row:auto;flex-direction:row;align-items:center;gap:12px}.wh-sws{flex-direction:row;flex-wrap:wrap;gap:12px 28px}.wh-cands li{grid-template-columns:minmax(0,1fr);gap:0}}
@media (prefers-reduced-motion:reduce){.wh *,.wh *::after{transition:none!important}}
`

    const RESULT = { visible: '路人看得到', hidden: '路人看不到', folded: '被折叠', deleted: '被删了', closed: '评论区关了', gone: '视频没了' }
    const MARKS = [1, 3, 6, 24, 72]
    const HOUR = 3600e3

    async function api(name, body, base = 'whale-comments/api/') {
      let res
      try {
        res = await fetch(BASE + base + name, body === undefined ? { credentials: 'same-origin' }
          : { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      } catch { throw Error('连不上 DSH，稍后再试') }
      const j = await res.json().catch(() => null)
      if (!j) throw Error(res.status === 404 ? '插件还没加载新版，重启 DSH 后再打开' : `请求失败（${res.status}）`)
      if (j.ok === false) throw Error(j.error || '没有成功')
      return j
    }
    const pad = n => String(n).padStart(2, '0')
    const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()) }
    function when(t, now = Date.now()) {
      const d = new Date(t), day = x => new Date(x).setHours(0, 0, 0, 0), diff = Math.round((day(now) - day(t)) / 864e5)
      return diff === 0 ? '今天 ' + hm(t) : diff === 1 ? '昨天 ' + hm(t) : diff === -1 ? '明天 ' + hm(t) : `${d.getMonth() + 1}月${d.getDate()}日 ${hm(t)}`
    }

    /** 顶部那句话：现在什么情况、该做什么。 */
    function describe(s) {
      const g = s.health?.gate, l = s.health?.level
      if (!s.account.loggedIn) return { tone: '', title: '先登录 B 站账号', text: '用手机 B 站扫码，扫的是哪个号，鲸鱼就用哪个号。登录后不会马上发评论，要你来打开。', act: 'login' }
      if (s.error || g?.state === 'broken') return { tone: 'bad', title: '安全账本读不出来，已停止发评', text: s.error || g.reason }
      if (g?.state === 'stopped') return { tone: 'bad', title: '已经停发', text: `${s.health.stop.reason}（${when(s.health.stop.at)}）。先去 B 站看看有没有通知，再用路人身份看看自己手动发的评论。确认恢复了，再从试发 1 条重新开始。`, act: 'release' }
      if (!s.switches.comment) return { tone: '', title: s.switches.browse ? '只刷片和点赞，不发评论' : '鲸鱼在休息', text: `打开自动评论后先试发 1 条，${s.health.safety.trialHours} 小时后路人还看得到，再放开到每天 ${l.daily} 条。连续 ${s.health.safety.foldStreak} 条看不到会自己停。`, act: 'start' }
      if (!s.switches.browse) return { tone: '', title: '刷片关着，所以也没有新评论', text: '打开“自动刷片和点赞”就会继续。', act: 'browse' }
      if (g?.state === 'trial') return { tone: 'wait', title: '准备试发第 1 条', text: '下一轮刷片时会挑最有把握的视频试一条，结果出来前不会发第二条。', act: 'wake' }
      if (g?.state === 'trial-wait') return { tone: 'wait', title: '试发的那条在等复查', text: g.reason + '。' }
      const why = { daily: g.reason + '，今天只刷片和点赞。', round: g.reason + '。', gap: g.reason + '。', checking: g.reason + '。' }[g.state] ?? '有合适的视频就发，没有就不凑数。'
      return { tone: 'ok', title: '正常运行', text: why, act: g.ok ? 'wake' : null }
    }

    function Whale({ size = 18 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M3 12.5c0-3 2.8-5 6.5-5 4.6 0 6.3 3.6 9 3.6' }), h('path', { d: 'M3 12.5C3 16.5 6.6 19 11 19c4.8 0 7.7-3 7.7-7.6' }),
        h('path', { d: 'M18.6 11.2c-.3-2.2-1.5-3.3-3-3.7M18.6 11.2c.5-2.2 1.4-3.2 2.9-3.4' }), h('path', { d: 'M7.5 12.4v.1' }))
    }
    const Switch = ({ on, disabled, label, onChange }) => h('label', { className: 'wh-sw' }, label, h('input', { type: 'checkbox', role: 'switch', checked: on, disabled, onChange: e => onChange(e.target.checked) }), h('i'))

    function Login({ onDone, onClose, current }) {
      const [qr, setQr] = useState({ status: 'starting' }), run = useRef(0), box = useRef(null)
      const post = (name, body = {}) => api('auth/qr/' + name, body, 'dsh-bili/api/')
      const start = useCallback(async () => {
        const me = ++run.current
        setQr({ status: 'starting' })
        try {
          let r = await post('start')
          for (;;) {
            if (me !== run.current) return
            setQr(r)
            if (r.status === 'success') { onDone(r.account); return }
            if (!['waiting', 'scanned'].includes(r.status)) return
            await new Promise(f => setTimeout(f, 2100))
            if (me !== run.current) return
            r = await post('poll', { id: r.id })
          }
        } catch (e) { if (me === run.current) setQr({ status: 'error', error: e.message }) }
      }, [])
      const close = useCallback(() => { run.current++; if (qr.id && ['waiting', 'scanned'].includes(qr.status)) post('cancel', { id: qr.id }).catch(() => {}); onClose() }, [qr, onClose])
      useEffect(() => { start(); return () => { run.current++ } }, [start])
      useEffect(() => { box.current?.focus() }, [])
      const tip = { starting: '正在生成二维码', waiting: '打开手机 B 站，用要给鲸鱼的那个号扫码', scanned: '扫到了，在手机上点确认', expired: '二维码过期了', error: qr.error, cancelled: '已取消' }[qr.status]
      return h('div', { className: 'wh-mask', onMouseDown: e => e.target === e.currentTarget && close(), onKeyDown: e => e.key === 'Escape' && close() },
        h('div', { className: 'wh-dlg', role: 'dialog', 'aria-modal': true, 'aria-label': '登录 B 站', tabIndex: -1, ref: box },
          h('h2', null, current ? '换一个号' : '登录 B 站'),
          h('p', null, current ? `现在是“${current}”。换号后自动评论会先关上。` : '登录信息只存在这台电脑上。'),
          h('div', { className: 'wh-qr' }, qr.image ? h('img', { src: qr.image, alt: 'B 站登录二维码' }) : qr.status === 'starting' ? '生成中' : '没有二维码'),
          h('p', { role: 'status' }, tip),
          h('div', { className: 'wh-act' },
            ['expired', 'error', 'cancelled'].includes(qr.status) ? h('button', { className: 'wh-btn main', onClick: start }, '重新生成') : null,
            h('button', { className: 'wh-btn', onClick: close }, '取消'))))
    }

    function Item({ c, now }) {
      const bad = c.result === 'folded' || c.result === 'hidden' || c.result === 'deleted'
      const got = (c.like || 0) + (c.replies || 0) > 0
      const label = RESULT[c.result] ?? (c.tracked ? '等复查' : '没有复查过')
      return h('li', { className: 'wh-item' },
        h('p', { className: 'wh-text' }, c.text),
        h('div', { className: 'wh-side' },
          got ? h('span', { className: 'wh-fb' }, [c.like ? `${c.like} 赞` : '', c.replies ? `${c.replies} 回复` : ''].filter(Boolean).join(' · ')) : null,
          h('span', { className: 'wh-res' + (bad ? ' bad' : '') }, label),
          c.tracked && c.kind !== 'reply' ? h('span', { className: 'wh-marks', role: 'img', 'aria-label': `已复查 ${c.checks.length} 次` },
            MARKS.map((m, i) => {
              const k = c.checks.findLast(k => k.at >= c.at + m * HOUR && (i === MARKS.length - 1 || k.at < c.at + MARKS[i + 1] * HOUR))
              return h('i', { key: m, className: k?.result ?? '', title: `${m} 小时：${k ? RESULT[k.result] : c.at + m * HOUR > now ? '还没到' : '没查'}` })
            })) : null),
        h('div', { className: 'wh-meta' },
          h('span', null, when(c.at, now)), c.kind === 'reply' ? h('span', null, '回复别人') : null,
          c.link ? h('a', { href: c.link, target: '_blank', rel: 'noreferrer', title: c.title }, c.title) : h('span', null, c.title)))
    }
    function Comments({ list, now, empty }) {
      const [n, setN] = useState(15)
      if (!list.length) return h('p', { className: 'wh-empty' }, empty)
      return h(Fragment, null, h('ul', { className: 'wh-list' }, list.slice(0, n).map(c => h(Item, { key: c.rpid, c, now }))),
        list.length > n ? h('button', { className: 'wh-btn wh-more', onClick: () => setN(n + 20) }, '再看一些') : null)
    }

    function Replies() {
      const [s, set] = useState({ busy: true })
      const load = useCallback(async () => { set({ busy: true }); try { set(await api('replies')) } catch (e) { set({ error: e.message }) } }, [])
      useEffect(() => { load() }, [load])
      if (s.busy) return h('p', { className: 'wh-empty' }, '正在读收件箱')
      if (s.error) return h('div', { className: 'wh-empty' }, s.error, h('div', { className: 'wh-more' }, h('button', { className: 'wh-btn', onClick: load }, '再试一次')))
      if (!s.items.length) return h('p', { className: 'wh-empty' }, '最近 3 天没有人回复或 @ 这个号。')
      return h('ul', { className: 'wh-list' }, s.items.map(r => h('li', { key: r.id, className: 'wh-item' },
        h('div', null, h('p', { className: 'wh-text' }, r.text), r.mine ? h('p', { className: 'wh-quote' }, r.mine) : null),
        h('div', { className: 'wh-meta' }, h('span', null, r.who), h('span', null, when(r.at)), r.link ? h('a', { href: r.link, target: '_blank', rel: 'noreferrer' }, '去看') : null))))
    }

    function Try({ videos }) {
      const [bv, setBv] = useState(''), [s, set] = useState({})
      const go = async e => {
        e?.preventDefault()
        if (!bv.trim() || s.busy) return
        set({ busy: true })
        try { set(await api('try', { bvid: bv })) } catch (x) { set({ error: x.message }) }
      }
      return h('div', { className: 'wh-form' }, h('div', { className: 'wh-set' },
        h('h3', null, '看看它会怎么评'), h('p', null, '和自动评论走同一套：写 5 条不同路子的，再挑最想点赞的一条，不到 7 分就不发。这里只写给你看，不会发出去。'),
        h('form', { className: 'wh-line', onSubmit: go },
          h('input', { className: 'wh-in', value: bv, onChange: e => setBv(e.target.value), placeholder: '视频链接或 BV 号', 'aria-label': '视频链接或 BV 号', list: 'wh-recent' }),
          h('datalist', { id: 'wh-recent' }, videos.map(v => h('option', { key: v.bvid, value: v.bvid }, v.title))),
          h('button', { className: 'wh-btn main', style: { height: 36 }, disabled: s.busy || !bv.trim() }, s.busy ? '正在看和写' : '试写')),
        s.busy ? h('p', { style: { marginTop: 12 }, role: 'status' }, '没看过的视频要先读一遍，一般一两分钟。') : null,
        s.error ? h('p', { style: { marginTop: 12, color: 'var(--dsw-alias-state-error-primary)' }, role: 'alert' }, s.error) : null,
        s.ok ? h('div', { className: 'wh-panel wh-pick' },
          h('div', { className: 'wh-row' }, h('span', { className: 'wh-sub' }, s.title), s.score != null ? h('span', { className: 'wh-sub' }, `${s.score} 分`) : null),
          h('p', { className: 'wh-text', style: { marginTop: 8, color: 'var(--dsw-alias-label-primary)' } }, s.picked || '这条不发'),
          h('p', { style: { margin: '6px 0 0' } }, s.why),
          h('ul', { className: 'wh-cands' }, s.candidates.filter(c => c.text !== s.picked).map((c, i) => h('li', { key: i, className: c.ok ? '' : 'no', title: c.ok ? undefined : '碰了底线，直接去掉' }, h('span', null, c.angle || '其他'), c.text)))) : null))
    }

    function Settings({ s, save, say }) {
      const [m, setM] = useState(null), [b, setB] = useState(''), [w, setW] = useState({}), [busy, setBusy] = useState('')
      useEffect(() => { api('models').then(r => { setM(r); setB(r.browse.provider ? JSON.stringify([r.browse.provider, r.browse.model]) : ''); setW(r.writer) }).catch(e => setM({ error: e.message })) }, [])
      const send = async (what, body) => { setBusy(what); try { say((await api('models', body)).note) } catch (e) { say(e.message, true) } setBusy('') }
      const pick = (key, label, list) => h('label', null, label, h('select', { value: s.health?.safety[key], onChange: e => save('limits', { [key]: Number(e.target.value) }) }, list.map(n => h('option', { key: n, value: n }, n))))
      const preset = m?.presets?.find(p => p.baseUrl && p.baseUrl === w.baseUrl)
      return h('div', { className: 'wh-form' },
        h('section', { className: 'wh-set' }, h('h3', null, '每天最多'),
          h('p', null, '先试发 1 条，路人看得到就按这里的条数发。写得不够好的不发，所以有时会少几条。连续几条看不到会自己停。'),
          s.health ? h('div', { className: 'wh-num' }, pick('maxDaily', '评论', [1, 3, 5, 8, 10, 12]), pick('perRound', '每次醒来评论', [1, 2, 3]), pick('replyDaily', '回复别人', [0, 1, 2, 3, 5]), pick('likeDaily', '点赞', [0, 5, 10, 15, 20]), pick('gapMinutes', '两条评论至少隔（分钟）', [5, 10, 20, 30, 60])) : null),
        h('section', { className: 'wh-set' }, h('h3', null, '刷片时间'), h('p', { style: { margin: 0 } }, (s.windows.join('、') || '还没设置') + '。要改去“设置 → 养鱼”。')),
        m?.error ? h('p', { className: 'wh-sub' }, m.error) : !m ? h('p', { className: 'wh-sub' }, '正在读模型列表') : h(Fragment, null,
          h('section', { className: 'wh-set' }, h('h3', null, '刷片用的模型'), h('p', null, '负责挑视频、看画面和点赞。', m.actual ? `上一轮实际用的是 ${m.actual.model}。` : ''),
            h('div', { className: 'wh-line' },
              h('select', { className: 'wh-in', 'aria-label': '刷片模型', value: b, onChange: e => setB(e.target.value) }, h('option', { value: '' }, '跟随 DSH 默认'),
                m.catalog.map(g => h('optgroup', { key: g.provider, label: g.label }, g.models.map(x => h('option', { key: x.id, value: JSON.stringify([g.provider, x.id]) }, x.name || x.id))))),
              h('button', { className: 'wh-btn', style: { height: 36 }, disabled: busy === 'b', onClick: () => { const [provider, model] = b ? JSON.parse(b) : ['', '']; send('b', { browse: { provider, model } }) } }, '保存'))),
          h('section', { className: 'wh-set' }, h('h3', null, '写评论用的模型'), h('p', null, m.writerKey ? '密钥已经配好。' : '还没有密钥，写评会失败。'),
            h('div', { className: 'wh-line' },
              h('select', { className: 'wh-in', 'aria-label': '写评接口', value: preset?.id ?? 'custom', onChange: e => { const p = m.presets.find(p => p.id === e.target.value); setW({ baseUrl: p.baseUrl, model: p.models[0]?.id ?? '' }) } }, m.presets.map(p => h('option', { key: p.id, value: p.id }, p.label))),
              preset ? null : h('input', { className: 'wh-in', 'aria-label': '接口地址', placeholder: 'https:// 接口地址', value: w.baseUrl, onChange: e => setW({ ...w, baseUrl: e.target.value }) }),
              h('input', { className: 'wh-in', 'aria-label': '写评模型名', value: w.model, list: 'wh-writer', onChange: e => setW({ ...w, model: e.target.value }) }),
              h('datalist', { id: 'wh-writer' }, (preset?.models ?? []).map(x => h('option', { key: x.id, value: x.id }, x.name))),
              h('button', { className: 'wh-btn', style: { height: 36 }, disabled: busy === 'w', onClick: () => send('w', { writer: w }) }, '保存')))))
    }

    function WhalePage() {
      const [s, setS] = useState(null), [err, setErr] = useState(''), [note, setNote] = useState(null), [tab, setTab] = useState('all'), [busy, setBusy] = useState(''), [login, setLogin] = useState(false)
      useEffect(() => {
        let el = document.getElementById(STYLE_ID)
        if (!el) { el = document.createElement('style'); el.id = STYLE_ID; document.head.appendChild(el) }
        if (el.textContent !== CSS) el.textContent = CSS
      }, [])
      const load = useCallback(async () => { try { setS(await api('state')); setErr('') } catch (e) { setErr(e.message) } }, [])
      useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load() }, 60e3); return () => clearInterval(t) }, [load])
      const say = (text, bad) => setNote({ text, bad })
      const act = async (name, body = {}, done) => {
        setBusy(name)
        try { const r = await api(name, body); if (r.switches) setS(r); if (r.state) setS(r.state); if (done) say(typeof done === 'function' ? done(r) : done) } catch (e) { say(e.message, true) }
        setBusy('')
      }
      if (!s) return h('div', { className: 'wh' }, h('div', { className: 'wh-col' }, h('div', { className: 'wh-head' }, h('h1', null, '鲸鱼')), h('p', { className: 'wh-empty', role: err ? 'alert' : 'status' }, err || '正在读取')))
      const d = describe(s), l = s.health?.level, n = s.totals
      const action = {
        login: () => h('button', { className: 'wh-btn main', onClick: () => setLogin(true) }, '扫码登录'),
        release: () => h('button', { className: 'wh-btn main', disabled: !!busy, onClick: () => act('release', {}, '好，下一条按试发处理') }, '已经恢复，重新试发'),
        start: () => h('button', { className: 'wh-btn main', disabled: !!busy, onClick: () => act('switch', { comment: true }) }, '打开自动评论'),
        browse: () => h('button', { className: 'wh-btn main', disabled: !!busy, onClick: () => act('switch', { browse: true }) }, '打开刷片'),
        wake: () => h('button', { className: 'wh-btn', disabled: !!busy, onClick: () => act('wake', {}, '已经叫醒，几秒后开始') }, '现在刷一轮'),
      }[d.act]
      const tabs = [['all', '全部评论'], ['best', '反馈最好'], ['replies', '收到的回复'], ['try', '试写'], ['set', '设置']]
      return h('div', { className: 'wh' }, h('div', { className: 'wh-col' },
        h('header', { className: 'wh-head' }, h('h1', null, '鲸鱼'),
          s.account.loggedIn ? h('div', { className: 'wh-who' }, h('span', null, s.account.name), h('button', { className: 'wh-btn', onClick: () => setLogin(true) }, '换号')) : null),
        note || err ? h('div', { className: 'wh-note' + (note?.bad || err ? ' bad' : ''), role: 'status' }, h('span', null, err || note.text), h('button', { onClick: () => { setNote(null); setErr('') }, 'aria-label': '关掉提示' }, '✕')) : null,
        h('section', { className: 'wh-panel wh-now', 'aria-label': '现在的状态' },
          h('div', { className: 'wh-say' }, h('span', { className: 'wh-dot ' + d.tone }), h('div', null, h('h2', null, d.title), h('p', null, d.text), action ? h('div', { className: 'wh-act' }, action()) : null)),
          s.account.loggedIn ? h('div', { className: 'wh-sws' },
            h(Switch, { label: '自动刷片和点赞', on: s.switches.browse, disabled: !!busy, onChange: v => act('switch', { browse: v }) }),
            h(Switch, { label: '自动评论', on: s.switches.comment, disabled: !!busy, onChange: v => act('switch', { comment: v }) })) : null,
          s.health && s.account.loggedIn ? h('div', { className: 'wh-today' },
            h('span', null, '今天看了', h('b', null, `${s.today.reads} 条`)), h('span', null, '点赞', h('b', null, `${s.today.likes} / ${s.today.likeMax}`)),
            h('span', null, '评论', h('b', null, `${s.health.today.comments} / ${s.health.stage === 'normal' ? l.daily : 1}`)), h('span', null, '回复', h('b', null, s.health.today.replies)),
            s.switches.browse && s.plan ? h('span', null, '下一轮', h('b', null, when(s.plan.at))) : null) : null),
        s.strip.length ? h('section', { className: 'wh-panel wh-seen' },
          h('div', { className: 'wh-row' }, h('h3', null, '路人看得到吗'), h('button', { className: 'wh-btn text', disabled: !!busy, onClick: () => act('recheck', {}, r => r.limited ? 'B 站限制了请求，剩下的晚点会自动再查' : r.checked ? `复查了 ${r.checked} 条` : '还没有到复查时间的评论') }, busy === 'recheck' ? '正在复查' : '现在复查')),
          h('div', { className: 'wh-bars', role: 'img', 'aria-label': `最近 ${s.strip.length} 条评论的可见情况` }, s.strip.map(c => h('i', { key: c.rpid, className: c.result === 'hidden' ? 'folded' : ['visible', 'folded', 'deleted'].includes(c.result) ? c.result : 'none', title: `${when(c.at)}　${RESULT[c.result] ?? '没查过'}\n${c.title}` }))),
          h('div', { className: 'wh-row' }, h('div', { className: 'wh-key' }, h('span', { className: 'v' }, '看得到'), h('span', { className: 'f' }, '看不到'), h('span', { className: 'd' }, '被删'), h('span', null, '没查过或没法判断')),
            h('span', { className: 'wh-sub' }, n.judged ? `查清的 ${n.judged} 条里，${n.visible} 条看得到，拿到 ${n.likes} 赞、${n.replies} 回复` : '发出 1 小时后开始复查'))) : null,
        h('div', { className: 'wh-tabs', role: 'tablist' }, tabs.map(([id, name]) => h('button', { key: id, role: 'tab', 'aria-selected': tab === id, onClick: () => setTab(id) }, name))),
        tab === 'all' ? h(Comments, { list: s.comments, now: s.now, empty: '这个号还没有发过评论。' })
          : tab === 'best' ? h(Comments, { list: s.best, now: s.now, empty: '还没有评论拿到赞或回复。拿到以后，写评时会照着它们的路子学。' })
          : tab === 'replies' ? h(Replies) : tab === 'try' ? h(Try, { videos: s.recentVideos }) : h(Settings, { s, save: act, say })),
        login ? h(Login, { current: s.account.loggedIn ? s.account.name : '', onClose: () => setLogin(false), onDone: a => { setLogin(false); say(`已登录：${a?.name ?? ''}`); load() } }) : null)
    }

    exports.inject = ['slots']
    exports.apply = ctx => {
      ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 25, label: () => '鲸鱼' }, Whale))
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID }, WhalePage))
    }
    exports.WhalePage = WhalePage
    return module.exports
  },
})
