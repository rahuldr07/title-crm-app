window.App = (() => {
  const { icon, esc, avatar, initials } = UI
  const routes = []
  const load = (k) => { try { return localStorage.getItem(k) } catch { return null } }
  const save = (k, v) => { try { localStorage.setItem(k, v) } catch { /* storage blocked */ } }
  const systemTheme = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const state = {
    role: load('tcrm.role') || 'admin',
    theme: load('tcrm.theme') || systemTheme(),
  }

  const route = (path, def) => routes.push({ path, parts: path.split('/'), ...def })
  const me = () => D.personas[state.role]
  const can = (cap) => D.caps[state.role].includes(cap)
  const inDept = () => (UI.person(me().id)?.dep.length ?? 0) > 0

  const NAV = [
    ['Production', [
      ['mywork', 'My work', 'inbox', () => !can('all')],
      ['mypay', 'My payslips', 'rupee', () => !can('pricing')],
      ['myperf', 'How I’m doing', 'star', inDept],
      ['dash', 'Dashboard', 'home', () => can('all'), { n: 2, tone: 'danger' }],
      ['orders', 'Orders', 'list', () => true],
      ['assign', 'Assignment', 'shuffle', () => can('assign'), { n: 32, tone: 'warning' }],
      ['intake', 'Order intake', 'mail', () => can('all'), { n: 3 }],
      ['commitment', 'Commitment report', 'file', () => true],
    ]],
    ['Business', [
      ['leads', 'Leads', 'target', () => can('pricing'), { n: 3, tone: 'warning' }],
      ['billing', 'Invoicing', 'dollar', () => can('pricing')],
    ]],
    ['HRMS', [
      ['attend', 'Attendance', 'clock', () => can('all')],
      ['leave', 'Leave', 'calendar', () => true],
      ['payroll', 'Payroll', 'rupee', () => can('pricing')],
      ['payslips', 'Payslips', 'receipt', () => can('pricing')],
      ['hiring', 'Recruitment', 'userplus', () => can('people')],
      ['petty', 'Petty cash', 'wallet', () => can('pricing')],
      ['loans', 'Loans & advances', 'coins', () => true],
    ]],
    ['Reference', [
      ['counties', 'County coverage', 'map', () => true],
      ['linkcheck', 'Link monitor', 'link', () => true, { n: 5, tone: 'danger' }],
    ]],
    ['Insight', [['reports', 'Reports', 'chart', () => can('all')]]],
    ['Configure', [
      ['integ', 'Integrations', 'plug', () => can('config')],
      ['company', 'Company', 'settings', () => can('people')],
    ]],
  ]
  const navItems = () => NAV.flatMap(([g, items]) => items.filter((i) => i[3]()).map((i) => ({ g, id: i[0], l: i[1], ic: i[2], badge: i[4] })))
  const home = () => (can('all') ? 'dash' : 'mywork')

  const parse = () => {
    const raw = location.hash.replace(/^#\/?/, '') || home()
    const [path, qs] = raw.split('?')
    const q = Object.fromEntries(new URLSearchParams(qs || ''))
    const segs = path.split('/').filter(Boolean)
    for (const r of routes) {
      if (r.parts.length !== segs.length) continue
      const params = {}
      if (r.parts.every((p, i) => (p.startsWith(':') ? ((params[p.slice(1)] = decodeURIComponent(segs[i])), true) : p === segs[i]))) return { r, q, params, path }
    }
    return { r: null, q, params: {}, path }
  }

  const refused = (cap) => `${UI.head({ title: 'You do not have access to this', sub: `Signed in as ${esc(me().name)} — ${esc(me().role)}.` })}${UI.card({ body: `<div class="stack-sm"><p>This screen needs the “${cap}” capability. Ask a company admin to change your role if you should be able to see it.</p><div>${UI.btn('Back to where you were', { href: '#/' + home(), v: 'outline', icon: 'left' })}</div></div>` })}`
  const notFound = () => `${UI.head({ title: 'That page is not here', sub: 'It may have been removed, or the link may be out of date.' })}${UI.btn(`Back to ${can('all') ? 'the dashboard' : 'my work'}`, { href: '#/' + home(), icon: 'left' })}`

  const sidebar = (active) => {
    let html = '', last = ''
    for (const it of navItems()) {
      if (it.g !== last) { html += `<div class="tf-sidebar__group">${it.g}</div>`; last = it.g }
      const b = it.badge ? `<span class="tf-nav-item__badge" ${it.badge.tone ? `data-tone="${it.badge.tone}"` : ''}>${it.badge.n}</span>` : ''
      html += `<a class="tf-nav-item" href="#/${it.id}" ${active === it.id ? 'aria-current="page"' : ''}>${icon(it.ic)}<span>${it.l}</span>${b}</a>`
    }
    const m = me()
    return `<aside class="tf-sidebar side" aria-label="Main navigation">
      <div class="tf-sidebar__brand"><span class="tf-sidebar__logo">T</span><div><div class="brand-name">Title CRM</div><div class="brand-sub">Production · Business · HR</div></div></div>
      <button class="ws" onclick="App.switcher()"><span class="av">FT</span><span class="grow"><b>${D.company.name}</b><span>${D.company.plan}</span></span>${icon('down')}</button>
      <nav>${html}</nav>
      <div class="me"><span class="tf-avatar tf-avatar--brand">${initials(m.name)}</span><div class="grow"><b>${m.name}</b><span>${m.role}</span></div><a class="icon-btn" style="color:var(--sidebar-foreground)" href="#/signin?step=out" aria-label="Sign out">${icon('logout')}</a></div>
    </aside>`
  }

  const clockText = () => `${UI.clock12(UI.at(0))} ET · ${UI.clock12(UI.at(9.5))} IST`
  const topbar = (title) => `<header class="top">
    <button class="icon-btn burger" aria-label="Open navigation" onclick="document.body.classList.add('nav-open')">${icon('menu')}</button>
    <div class="crumb">${D.company.name} · <b>${esc(title)}</b></div>
    <div class="spacer grow"></div>
    <span class="clock" title="Mon 3 Aug 2026 — every time on screen carries its zone">${clockText()}</span>
    <button class="search-btn" onclick="App.palette()" aria-label="Search">${icon('search')}<span class="lbl">Search</span><span class="tf-kbd">Ctrl K</span></button>
    <button class="icon-btn" onclick="App.notifications()" aria-label="Notifications — 2 unread, 3 need attention">${icon('bell')}<span class="dot"></span></button>
    <button class="icon-btn" onclick="App.theme()" aria-label="Switch theme">${icon(state.theme === 'dark' ? 'sun' : 'moon')}</button>
    <button class="who" onclick="App.roleMenu(this)" aria-label="Account — switch who you are viewing as">${avatar(me().id)}<div><b>${me().name}</b><span>${me().role}</span></div>${icon('down')}</button>
  </header>`

  const bottomNav = (active) => {
    if (can('all')) return ''
    const items = [['mywork', 'My work', 'inbox'], ['orders', 'Orders', 'list'], ['leave', 'Leave', 'calendar'], ['mypay', 'My payslips', 'rupee']].filter(([id]) => navItems().some((n) => n.id === id))
    return `<nav class="bottom-nav" aria-label="Quick navigation">${items.map(([id, l, ic]) => `<a href="#/${id}" ${active === id ? 'aria-current="page"' : ''}>${icon(ic)}${l}</a>`).join('')}<a href="javascript:void 0" onclick="document.body.classList.add('nav-open')">${icon('more')}More</a></nav>`
  }

  const render = () => {
    const { r, q, params } = parse()
    document.documentElement.classList.toggle('dark', state.theme === 'dark')
    document.body.classList.remove('nav-open')
    const root = document.getElementById('root')
    if (r && r.bare) { root.innerHTML = r.render(q, params); document.title = `${r.title} · Title CRM`; return }
    let body
    const title = r ? (typeof r.title === 'function' ? r.title(params) : r.title) : 'Not found'
    if (!r) body = notFound()
    else if (r.cap && !r.cap.split('|').some(can)) body = refused(r.cap.split('|')[0])
    else body = r.render(q, params)
    const active = r ? r.nav || r.parts[0] : ''
    document.body.classList.toggle('has-bottom', !can('all'))
    root.innerHTML = `<div class="app">${sidebar(active)}<div class="scrim" onclick="document.body.classList.remove('nav-open')"></div><div class="main">${topbar(title)}<main class="content" id="main">${body}</main></div></div>${bottomNav(active)}`
    document.title = `${title} · ${D.company.name} · Title CRM`
    window.scrollTo(0, 0)
  }

  let layer = null
  const close = () => { layer?.remove(); layer = null }
  const dialog = ({ title, desc, body = '', foot, wide, cls = '' }) => {
    close()
    layer = document.createElement('div')
    layer.className = 'dialog-wrap'
    layer.innerHTML = `<div class="tf-overlay" onclick="App.close()"></div><div class="tf-dialog ${wide ? 'wide' : ''} ${cls}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="icon-btn tf-dialog__close" onclick="App.close()" aria-label="Close">${icon('x')}</button><h2 class="tf-dialog__title">${title}</h2>${desc ? `<p class="tf-dialog__description">${desc}</p>` : ''}${body}${foot ? `<div class="tf-dialog__footer">${foot}</div>` : ''}</div>`
    document.body.appendChild(layer)
    setTimeout(() => layer?.querySelector('input,textarea,select,.tf-dialog__footer .tf-btn:last-child')?.focus(), 30)
  }

  const toast = (msg, tone = 'success') => {
    let box = document.querySelector('.toasts')
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.appendChild(box) }
    const t = document.createElement('div')
    t.className = `tf-toast tf-toast--${tone}`
    t.innerHTML = `${icon(tone === 'danger' ? 'flag' : tone === 'warning' ? 'alert' : tone === 'info' ? 'info' : 'checkc')}<div class="tf-toast__text">${msg}</div>`
    box.appendChild(t)
    setTimeout(() => t.remove(), 3200)
  }
  const act = (msg, tone) => { close(); toast(msg, tone) }

  const stepUp = (why, done) => {
    dialog({
      title: 'Confirm it is you',
      desc: `${why} Confirm it is you first. This holds for a few minutes, so a second sensitive action does not ask again.`,
      body: `<div class="stack-sm"><div class="tf-segmented"><button class="tf-tab" aria-selected="true">Password</button><button class="tf-tab">Authenticator code</button><button class="tf-tab">Recovery code</button></div>${UI.field('Password', UI.input('Enter your password', '', 'password'))}</div>`,
      foot: `${UI.btn('Cancel', { v: 'outline', on: 'App.close()' })}${UI.btn('Confirm', { on: `App.act(${JSON.stringify(done)})` })}`,
    })
  }

  const roleMenu = (el) => {
    const pop = document.createElement('div')
    const r = el.getBoundingClientRect()
    close()
    layer = document.createElement('div')
    layer.innerHTML = `<div style="position:fixed;inset:0;z-index:69" onclick="App.close()"></div><div class="tf-menu menu-pop" style="top:${r.bottom + 8}px;right:${Math.max(12, innerWidth - r.right)}px;width:300px"><div class="tf-menu__label">View the product as</div><div class="role-switch">${Object.entries(D.personas).map(([k, p]) => `<button onclick="App.setRole('${k}')" aria-current="${k === state.role}">${avatar(p.id)}<span><b>${p.name}</b><span>${p.role} · ${D.caps[k].length} capabilities</span></span></button>`).join('')}</div><div class="tf-menu__sep"></div><a class="tf-menu__item" href="#/security" onclick="App.close()">${icon('shield')}Sign-in &amp; security</a><button class="tf-menu__item" onclick="App.lock()">${icon('lock')}Show the lock screen</button><button class="tf-menu__item" onclick="App.shortcuts()">${icon('key')}Keyboard shortcuts</button><a class="tf-menu__item" href="#/signin?step=out" onclick="App.close()">${icon('logout')}Sign out</a></div>`
    document.body.appendChild(layer)
    void pop
  }
  const setRole = (k) => { state.role = k; save('tcrm.role', k); close(); location.hash = '#/' + home(); render(); toast(`Viewing as ${D.personas[k].name} — ${D.personas[k].role}`, 'info') }
  const theme = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; save('tcrm.theme', state.theme); render() }

  const switcher = () => dialog({
    title: 'Switch company',
    desc: 'Each company is a separate workspace. Staff, orders, clients, counties and quality data are private to it — nothing is shared between companies.',
    body: `<div class="list-rows">${D.workspaces.map((w) => `<div class="lr"><span class="lr-ic">${w.i}</span><div class="grow"><b>${w.n}</b><span>${w.plan}</span></div>${w.current ? UI.chip('Current', 'success') : UI.btn('Switch', { v: 'outline', size: 'sm', on: `App.act('Switched to ${w.n}','info')` })}</div>`).join('')}<a class="lr" href="#/onboard" onclick="App.close()" style="text-decoration:none"><span class="lr-ic">${icon('plus')}</span><div class="grow"><b>Add a company</b><span>Set up a new workspace</span></div></a></div>`,
  })

  const notifications = () => dialog({
    title: 'Notifications',
    body: `<div class="stack-sm"><div class="kv-label">Needs attention now</div><div class="list-rows">${D.notifications.filter((n) => !n.cap || can(n.cap)).map((n) => `<a class="lr" href="${n.href}" onclick="App.close()" style="text-decoration:none"><span class="lr-ic ${n.tone === 'danger' ? 'bad' : n.tone === 'warning' ? 'warn' : 'info'}">${icon(n.icon)}</span><div class="grow"><b>${n.t}</b><span>${n.d}</span></div>${icon('right')}</a>`).join('')}</div></div>`,
    foot: `<span class="grow small">2 unread.</span>${UI.btn('Mark all read', { v: 'outline', on: "App.act('Everything is read.')" })}`,
  })

  const shortcuts = () => dialog({
    title: 'Keyboard shortcuts', wide: true,
    body: UI.table({ cols: [{ l: 'Key', r: (r) => `<span class="tf-kbd">${r[0]}</span>` }, { l: 'What it does', r: (r) => r[1] }, { l: 'Where', r: (r) => r[2] }], rows: [['j', 'Move to the next row', 'My work — your queue'], ['k', 'Move to the previous row', 'My work — your queue'], ['Enter', 'Open the row', 'My work — your queue'], ['n', 'Open the next order in your queue', 'An order'], ['f', 'Finish your stage, as the Finish button does', 'An order'], ['r', 'Go to Quality and its first rating', 'An order'], ['?', 'List these shortcuts', 'Anywhere'], ['Ctrl K', 'Search', 'Anywhere (⌘K on Mac)']] }) + `<label class="tf-choice mt-sm"><input type="checkbox" class="tf-switch" checked><span class="small">Single-key shortcuts — j, k, n, f, r and ? act only while you are not typing in a field. Turn them off if they get in the way of a screen reader or speech input.</span></label>`,
  })

  const palette = () => {
    dialog({ title: 'Search', cls: 'palette', body: `<input id="pq" placeholder="${can('pricing') ? 'Search pages, orders, people and clients' : 'Search pages, orders and people'}" oninput="App.paletteRun(this.value)" autocomplete="off"><div class="res" id="pres"></div>` })
    layer.querySelector('.tf-dialog__title').classList.add('tf-sr-only')
    layer.querySelector('.tf-dialog__close').classList.add('hidden')
    paletteRun('')
  }
  const paletteRun = (v) => {
    const words = v.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = (s) => words.every((w) => s.toLowerCase().split(/[\s,·\-/]+/).some((p) => p.startsWith(w)))
    const groups = []
    const pages = navItems().filter((n) => !words.length || hit(n.l)).map((n) => [`#/${n.id}`, n.l, n.g, n.ic])
    groups.push(['Pages', pages])
    if (words.length) {
      groups.push(['Orders', D.orders.filter((o) => (can('all') || Object.values(o.a).includes(me().id)) && hit(`${o.id} ${o.cl} ${o.pr} ${o.prop} ${o.co}`)).map((o) => [`#/orders/${o.id}`, `${o.id} — ${o.prop}`, o.cl, 'file'])])
      groups.push(['People', D.staff.filter((s) => (can('people') || can('assign') || s.id === me().id) && hit(s.n)).map((s) => [`#/staff/${s.id}`, s.n, s.role, 'user'])])
      if (can('pricing')) groups.push(['Clients', D.clients.filter((c) => hit(`${c.code} ${c.n}`)).map((c) => [`#/clients/${c.code}`, c.n, c.code, 'building'])])
    }
    const html = groups.filter((g) => g[1].length).map(([g, rows]) => `<div class="grp">${g} · ${Math.min(8, rows.length)} of ${rows.length}</div>${rows.slice(0, 8).map(([h, l, hint, ic]) => `<a href="${h}" onclick="App.close()">${icon(ic)}${esc(l)}<span>${esc(hint)}</span></a>`).join('')}`).join('')
    document.getElementById('pres').innerHTML = html || `<p class="card-pad">Nothing matches “${esc(v)}”.</p>`
  }

  const lock = () => {
    close()
    layer = document.createElement('div')
    layer.className = 'lock'
    layer.innerHTML = `<div class="tf-card" role="dialog" aria-label="Session locked"><div style="display:grid;place-items:center">${avatar(me().id, { xl: true })}</div><h2 class="tf-h2" style="font-size:var(--text-xl)">Welcome back, ${me().first}</h2><p>You were away for a while, so we locked your session. Your work is still here.</p>${UI.input('Enter your password', '', 'password')}${UI.btn('Unlock', { cls: 'tf-btn--block tf-btn--lg', on: "App.act('Unlocked — welcome back')" })}<a class="tf-link small" href="#/signin" onclick="App.close()">Not ${me().first}? Sign out</a><p class="xs">Locked by the server after 30 minutes without activity. Background checks do not count as activity.</p></div>`
    document.body.appendChild(layer)
    layer.querySelector('input').focus()
  }

  const filter = (v) => {
    const t = v.toLowerCase()
    document.querySelectorAll('#main .tf-table tbody tr').forEach((tr) => { tr.style.display = tr.textContent.toLowerCase().includes(t) ? '' : 'none' })
  }

  addEventListener('hashchange', () => { close(); render() })
  addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette() }
    else if (e.key === 'Escape') { close(); document.body.classList.remove('nav-open') }
    else if (e.key === '?' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !layer) shortcuts()
  })

  return { route, render, can, me, state, dialog, close, toast, act, stepUp, roleMenu, setRole, theme, switcher, notifications, shortcuts, palette, paletteRun, lock, filter, home, navItems }
})()
