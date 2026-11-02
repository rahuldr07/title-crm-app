window.UI = (() => {
  const P = {
    home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
    inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
    list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
    shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
    mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
    file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8',
    target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    dollar: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6',
    clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
    calendar: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    rupee: 'M6 3h12M6 8h12M6 13l8.5 8M6 13h3a5 5 0 0 0 0-10',
    receipt: 'M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1zM16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8M12 17.5v-11',
    userplus: 'M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M8.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 8v6M23 11h-6',
    wallet: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4z',
    coins: 'M8 14a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82',
    map: 'M1 6v16l7-4 8 4 7-4V2l-7 4-8-4zM8 2v16M16 6v16',
    link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    chart: 'M3 3v18h18M18 17V9M13 17V5M8 17v-3',
    plug: 'M12 22v-5M9 8V2M15 8V2M18 8v5a6 6 0 0 1-12 0V8z',
    settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
    star: 'm12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z',
    search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
    bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
    moon: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z',
    sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42',
    menu: 'M3 12h18M3 6h18M3 18h18',
    right: 'm9 18 6-6-6-6',
    left: 'm15 18-6-6 6-6',
    down: 'm6 9 6 6 6-6',
    plus: 'M12 5v14M5 12h14',
    download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
    alert: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0zM12 9v4M12 17h.01',
    flag: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
    check: 'M20 6 9 17l-5-5',
    checkc: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3',
    x: 'M18 6 6 18M6 6l12 12',
    users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    layers: 'm12 2 10 5-10 5L2 7zM2 17l10 5 10-5M2 12l10 5 10-5',
    zap: 'M13 2 3 14h9l-1 8 10-12h-9z',
    message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
    key: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
    lock: 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zM7 11V7a5 5 0 0 1 10 0v4',
    upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
    more: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
    refresh: 'M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15',
    play: 'm5 3 14 9-14 9z',
    eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
    briefcase: 'M20 7H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2zM16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16',
    building: 'M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 12v.01M9 15v.01M9 18v.01',
    pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
    trend: 'M23 6l-9.5 9.5-5-5L1 18M17 6h6v6',
    award: 'M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.21 13.89 7 23l5-3 5 3-1.21-9.12',
    sparkle: 'M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z',
    info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01',
    package: 'M16.5 9.4 7.55 4.24M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.27 6.96 12 12.01l8.73-5.05M12 22.08V12',
    send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  }
  const icon = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.info}"/></svg>`

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const pad = (n) => String(n).padStart(2, '0')
  const at = (h) => new Date(D.NOW + h * D.H)
  const clock12 = (d) => { const hh = d.getUTCHours(); return `${hh % 12 || 12}:${pad(d.getUTCMinutes())} ${hh < 12 ? 'AM' : 'PM'}` }
  const date = (d) => `${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}/${d.getUTCFullYear()}`
  const et = (h) => `${date(at(h))} ${clock12(at(h))} ET`
  const ist = (h) => { const d = at(h + 9.5); return `${date(d)} ${clock12(d)} IST` }
  const dur = (h) => { const a = Math.abs(h); return a >= 48 ? `${Math.round(a / 24)}d` : a >= 1 ? `${Math.round(a)}h` : `${Math.max(1, Math.round(a * 60))}m` }
  const money = (n) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const money0 = (n) => '$' + Math.round(n).toLocaleString('en-US')
  const inr = (n) => (n < 0 ? '−' : '') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN')
  const person = (id) => D.staff.find((s) => s.id === id)
  const initials = (n) => n.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  const client = (code) => D.clients.find((c) => c.code === code)

  const chip = (text, tone = 'neutral', dot = true) => {
    const cls = { neutral: 'tf-badge--outline', brand: 'tf-badge--secondary', success: 'tf-badge--success', warning: 'tf-badge--warning', danger: 'tf-badge--danger', info: 'tf-badge--info' }[tone]
    return `<span class="tf-badge ${cls}">${dot ? '<i class="tf-badge__dot"></i>' : ''}${esc(text)}</span>`
  }
  const status = (k) => { const s = D.statuses[k]; return `<span class="st" style="--c:${s.c}"><i></i>${s.n}</span>` }

  const dueOf = (o) => {
    if (o.st === 'sent') return { cls: 'done', rel: o.sentLate ? 'delivered 3h late' : 'delivered on time' }
    if (o.st === 'canc') return { cls: '', rel: 'canceled' }
    if (D.statuses[o.st].g === 'exc') return { cls: 'paused', rel: 'clock paused' }
    if (o.due < 0) return { cls: 'late', rel: `${dur(o.due)} overdue` }
    if (o.due < 4) return { cls: 'soon', rel: `in ${dur(o.due)}` }
    return { cls: 'ok', rel: `in ${dur(o.due)}` }
  }
  const due = (o, both = false) => { const m = dueOf(o); return `<div class="due ${m.cls}"><span class="when">${et(o.due)}</span>${both ? `<span class="when">${ist(o.due)}</span>` : ''}<span class="rel">${m.rel}</span></div>` }
  const standing = (o) => { const m = dueOf(o); return m.cls === 'late' ? 'late' : m.cls === 'soon' ? 'soon' : m.cls === 'done' ? 'done' : m.cls === 'paused' ? 'paused' : 'ok' }

  const avatar = (id, opts = {}) => {
    if (!id) return `<span class="tf-avatar ${opts.sm ? 'tf-avatar--sm' : ''} empty" title="${esc(opts.title || 'Unassigned')}">·</span>`
    const p = person(id)
    const name = p ? p.n : id
    return `<span class="tf-avatar ${opts.sm ? 'tf-avatar--sm' : ''} ${opts.lg ? 'tf-avatar--lg' : ''} ${opts.xl ? 'tf-avatar--xl' : ''} brand ${opts.self ? 'self' : ''}" title="${esc(opts.title || name)}">${initials(name)}</span>`
  }
  const who = (id, sub) => { const p = person(id); return `<div class="row">${avatar(id, { sm: true })}<div><div class="semi">${esc(p?.n ?? '—')}</div>${sub ? `<div class="xs">${sub}</div>` : ''}</div></div>` }
  const owners = (o) => `<div class="owners">${D.stages.map((s) => avatar(o.a[s.k], { sm: true, self: o.self === s.k, title: o.a[s.k] ? `${s.n}: ${person(o.a[s.k]).n}${o.self === s.k ? ' — self-review conflict' : ''}` : `${s.n}: unassigned` })).join('')}</div>`

  const btn = (label, o = {}) => {
    const v = o.v ? `tf-btn--${o.v}` : ''
    const size = o.size ? `tf-btn--${o.size}` : ''
    const inner = `${o.icon ? icon(o.icon) : ''}${label ? esc(label) : ''}`
    const attrs = `class="tf-btn ${v} ${size} ${o.cls || ''}" ${o.title ? `title="${esc(o.title)}"` : ''} ${o.disabled ? 'disabled aria-disabled="true"' : ''} ${o.label ? `aria-label="${esc(o.label)}"` : ''}`
    if (o.href && !o.disabled) return `<a href="${o.href}" ${attrs}>${inner}</a>`
    return `<button type="button" ${attrs} ${o.on ? `onclick="${esc(o.on)}"` : ''}>${inner}</button>`
  }
  const btns = (...b) => `<div class="tf-btn-group">${b.filter(Boolean).join('')}</div>`

  const head = ({ title, sub, parent, actions }) => `<div class="page-head"><div>${parent ? `<a class="parent" href="${parent[1]}">${icon('left')}${esc(parent[0])}</a>` : ''}<h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${actions ? btns(...[].concat(actions)) : ''}</div>`
  const sec = (title, right = '') => `<div class="sec-title"><h2>${title}</h2>${right ? `<div>${right}</div>` : ''}</div>`

  const kpi = ({ l, v, hint, icon: ic, tone, href, on, pressed, chev }) => {
    const cls = `tf-metric kpi ${tone ? `kpi--${tone}` : ''}`
    const inner = `<div class="tf-metric__label">${esc(l)}${ic ? `<span class="tf-metric__icon">${icon(ic)}</span>` : ''}</div><div class="tf-metric__value">${v}</div>${hint ? `<div class="tf-metric__hint">${hint}</div>` : ''}${href || on ? icon('right', 'chev') : ''}`
    if (href) return `<a class="${cls}" href="${href}" ${pressed !== undefined ? `aria-pressed="${pressed}"` : ''}>${inner}</a>`
    if (on) return `<button type="button" class="${cls}" onclick="${esc(on)}" ${pressed !== undefined ? `aria-pressed="${pressed}"` : ''}>${inner}</button>`
    return `<div class="${cls}">${inner}</div>`
  }
  const kpis = (...k) => `<div class="kpis">${k.filter(Boolean).map(kpi).join('')}</div>`

  const card = ({ t, d, act, body = '', pad = true, foot, cls = '' }) => `<section class="tf-card ${cls}">${t || act ? `<div class="tf-card__header"><h3 class="tf-card__title">${t || ''}</h3>${d ? `<p class="tf-card__description">${d}</p>` : ''}${act ? `<div class="tf-card__action">${act}</div>` : ''}</div>` : ''}<div class="${pad ? 'tf-card__content' : ''}">${body}</div>${foot ? `<div class="tf-card__footer">${foot}</div>` : ''}</section>`

  const alert = (tone, title, desc = '', acts = '', ic) => {
    const i = ic || { danger: 'flag', warning: 'clock', info: 'info', success: 'checkc' }[tone] || 'info'
    return `<div class="tf-alert tf-alert--${tone} ${acts ? 'banner-row' : ''}" role="${tone === 'danger' ? 'alert' : 'status'}">${icon(i)}<div><div class="tf-alert__title">${title}</div>${desc ? `<div class="tf-alert__description">${desc}</div>` : ''}</div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`
  }
  const assume = (title, body) => `<div class="assume"><b>${title}</b>${body}</div>`
  const empty = (ic, title, text, action = '') => `<div class="tf-empty"><div class="tf-empty__icon">${icon(ic)}</div><h4 class="tf-empty__title">${title}</h4><p class="tf-empty__text">${text}</p>${action}</div>`

  const table = ({ cols, rows, href, foot, empty: emptyText = 'Nothing here yet.', min, footNote, label }) => {
    if (!rows.length) return `<div class="tf-table-wrap">${empty('list', 'Nothing to show', emptyText)}</div>`
    const th = cols.map((c) => `<th class="${c.num ? 'tf-cell-num' : ''}" ${c.w ? `style="width:${c.w}"` : ''}>${c.l}</th>`).join('')
    const tr = rows.map((r, i) => {
      const h = href ? href(r, i) : null
      const go = h ? esc(h.startsWith('javascript:') ? h.slice(11) : `location.hash='${h}'`) : ''
      return `<tr ${h ? `class="click" tabindex="0" onclick="${go}" onkeydown="if(event.key==='Enter'){${go}}"` : ''}>${cols.map((c) => `<td class="${c.num ? 'tf-cell-num mono' : ''} ${c.cls || ''}">${c.r(r, i)}</td>`).join('')}</tr>`
    }).join('')
    const tf = foot ? `<tfoot><tr>${foot.map((f, i) => `<td class="${cols[i]?.num ? 'tf-cell-num mono' : ''}">${f}</td>`).join('')}</tr></tfoot>` : ''
    return `<div class="tf-table-wrap"><table class="tf-table" ${min ? `style="min-width:${min}px"` : ''} ${label ? `aria-label="${esc(label)}"` : ''}><thead><tr>${th}</tr></thead><tbody>${tr}</tbody>${tf}</table>${footNote ? `<div class="tbl-foot">${footNote}</div>` : ''}</div>`
  }

  const link = (base, q, patch) => { const n = { ...q, ...patch }; Object.keys(n).forEach((k) => (n[k] === null || n[k] === undefined || n[k] === '') && delete n[k]); const s = new URLSearchParams(n).toString(); return `#/${base}${s ? `?${s}` : ''}` }
  const tabs = (items, active, base, q = {}, key = 'tab') => `<div class="tabbar"><div class="tf-underline-tabs" role="tablist">${items.filter(Boolean).map((t) => `<a class="tf-tab" role="tab" href="${link(base, {}, { ...(key === 'tab' ? {} : q), [key]: t.id })}" aria-selected="${t.id === active}">${esc(t.l)}${t.n ? ` <span class="tf-badge tf-badge--sm ${t.tone === 'danger' ? 'tf-badge--danger tf-badge--solid' : 'tf-badge--secondary'}">${t.n}</span>` : ''}</a>`).join('')}</div></div>`
  const seg = (items, active, base, q, key) => `<div class="tf-segmented" role="tablist">${items.map((t) => `<a class="tf-tab ${t.urgent ? 'urgent' : ''}" role="tab" href="${link(base, q, { [key]: t.id === items[0].id ? null : t.id })}" aria-selected="${t.id === active}">${esc(t.l)}${t.n !== undefined ? ` <b>${t.n}</b>` : ''}</a>`).join('')}</div>`
  const searchBox = (ph, val = '') => `<label class="tf-input-group">${icon('search')}<input type="search" placeholder="${esc(ph)}" value="${esc(val)}" aria-label="${esc(ph)}" oninput="App.filter(this.value)"></label>`
  const select = (label, opts, val) => `<select class="tf-select" aria-label="${esc(label)}">${opts.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>` }).join('')}</select>`

  const bars = (rows) => `<div class="bars">${rows.map((r) => `<div class="bar-row"><span class="lbl" title="${esc(r.l)}">${esc(r.l)}</span><span class="bar">${r.budget !== undefined ? `<i class="budget" style="width:${Math.min(100, r.budget)}%"></i>` : ''}<i class="${r.tone || ''}" style="width:${Math.min(100, r.v)}%${r.budget !== undefined ? ';height:50%;top:25%' : ''}"></i></span><span class="fig">${r.fig}</span></div>`).join('')}</div>`
  const progress = (pct, tone = '') => `<span class="bar" style="display:block"><i class="${tone}" style="width:${Math.min(100, pct)}%"></i></span>`

  const spark = (vals, { min = 0, max, labels = [], h = 170 } = {}) => {
    const W = 600, top = 14, bottom = 26, mx = max ?? Math.max(...vals), mn = min
    const x = (i) => 20 + (i * (W - 40)) / (vals.length - 1)
    const y = (v) => top + (1 - (v - mn) / (mx - mn)) * (h - top - bottom)
    const d = vals.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')
    const area = `${d} L${x(vals.length - 1)},${h - bottom} L${x(0)},${h - bottom} Z`
    const grid = [0, 0.5, 1].map((t) => { const yy = top + t * (h - top - bottom); return `<line x1="20" x2="${W - 20}" y1="${yy}" y2="${yy}"/>` }).join('')
    return `<svg class="spark" viewBox="0 0 ${W} ${h}" role="img" aria-label="Line chart">${grid}<path class="area" d="${area}"/><path class="line" d="${d}"/>${vals.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="4"><title>${labels[i] ?? ''} ${v}</title></circle>`).join('')}${labels.map((l, i) => (i % Math.ceil(labels.length / 8) === 0 || i === labels.length - 1 ? `<text x="${x(i)}" y="${h - 6}" text-anchor="middle">${l}</text>` : '')).join('')}</svg>`
  }

  const field = (label, control, hint) => `<label class="tf-field"><span class="tf-label">${label}</span>${control}${hint ? `<span class="tf-help">${hint}</span>` : ''}</label>`
  const input = (ph = '', val = '', type = 'text', cls = '') => `<input class="tf-input ${cls}" type="${type}" placeholder="${esc(ph)}" value="${esc(val)}">`
  const textarea = (ph = '', val = '') => `<textarea class="tf-textarea" placeholder="${esc(ph)}">${esc(val)}</textarea>`

  return { icon, esc, at, et, ist, dur, date, clock12, money, money0, inr, person, initials, client, chip, status, due, dueOf, standing, avatar, who, owners, btn, btns, head, sec, kpi, kpis, card, alert, assume, empty, table, tabs, seg, link, searchBox, select, bars, progress, spark, field, input, textarea }
})()
