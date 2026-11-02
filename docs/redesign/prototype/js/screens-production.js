(() => {
  const { icon, esc, et, ist, money, person, status, due, standing, avatar, who, owners, btn, btns, head, sec, kpis, card, alert, table, tabs, seg, chip, bars, searchBox, select, field, input, textarea, spark, assume, empty } = UI
  const can = (c) => App.can(c)
  const me = () => App.me()
  const visible = () => (can('all') ? D.orders : D.orders.filter((o) => Object.values(o.a).includes(me().id)))
  const order = (id) => D.orders.find((o) => o.id === id)
  const stageName = (k) => D.statuses[k]?.n ?? k
  const curStage = (o) => (o.st === 'wip' ? 'search' : o.st === 'upload' ? 'rts' : o.st)
  const holder = (o) => o.a[curStage(o)]

  const orderRow = (cols) => cols
  const C = {
    order: { l: 'Order', r: (o) => `<div class="mono semi">${o.id}</div><span class="tf-cell-sub">${o.cl}</span>` },
    product: { l: 'Product', r: (o) => `<span class="semi">${o.pr}</span>` },
    prop: { l: 'Property', r: (o) => `<div class="semi">${esc(o.prop)}</div><span class="tf-cell-sub">${o.co}, ${o.state}</span>` },
    stage: { l: 'Stage', r: (o) => status(o.st) },
    due: { l: 'Due (ET)', r: (o) => due(o) + (o.behind ? `<div class="xs t-warn semi">behind its ${o.behind} checkpoint</div>` : '') },
    owners: { l: 'Stage owners, Search → RTS', r: (o) => owners(o) },
    age: { l: 'Age in stage', r: (o) => `<span class="semi">${o.age}</span>${o.flag ? `<span class="tf-cell-sub t-bad">${esc(o.flag)}</span>` : ''}` },
  }
  void orderRow

  App.route('dash', {
    title: 'Dashboard', cap: 'all',
    render: (q) => {
      const s = D.stats
      const counts = Object.fromEntries(Object.keys(D.statuses).map((k) => [k, D.orders.filter((o) => o.st === k).length]))
      const pick = q.st
      const list = pick ? D.orders.filter((o) => o.st === pick) : D.orders.filter((o) => standing(o) === 'late')
      return `${head({ title: 'Dashboard', sub: `Everything live in ${D.company.name} right now.`, actions: [btn('Reports', { v: 'outline', href: '#/reports', icon: 'chart' }), btn('New order', { href: '#/orders/new', icon: 'plus' })] })}
      <section class="tf-hero hero"><div class="stack-xs"><span class="tf-hero__eyebrow">Right now · 5:30 PM ET</span><h2 class="tf-hero__title">2 orders are past due, and 1 lands within 4 hours.</h2><p class="tf-hero__text">MGR is already owed an explanation on 4192254-2 — nobody has picked up its search. Assigning it clears the worst of today.</p></div>${btns(btn('Open 4192254-2', { cls: 'tf-btn--on-hero', href: '#/orders/4192254-2' }), btn('Exceptions', { v: 'ghost-inverse', href: '#/assign?tab=exceptions' }))}</section>
      ${kpis(
        { l: 'Past due', v: s.pastDue, hint: 'client already owed an explanation', icon: 'alert', tone: 'bad', href: '#/orders?pill=late' },
        { l: 'Due within 4h', v: s.soon, hint: 'act now to stay on time', icon: 'clock', tone: 'warn', href: '#/orders?pill=soon' },
        { l: 'Open orders', v: s.open, hint: '90 from today, 14 from earlier days', icon: 'list', href: '#/orders' },
        { l: 'Unassigned stages', v: s.unassigned, hint: 'nobody picked them up', icon: 'shuffle', href: '#/assign?tab=exceptions' },
        { l: 'On time · 30 days', v: s.onTime + '%', hint: 'target 98% — 7.9 pts under', icon: 'checkc', tone: 'warn', on: 'App.onTime()' },
      )}
      ${sec('Pipeline', '<span class="small">Click a stage to filter the list below</span>')}
      <div class="chip-row">${Object.entries(D.statuses).map(([k, v]) => `<a class="pchip" style="--c:${v.c}" href="${UI.link('dash', {}, { st: pick === k ? null : k })}" aria-pressed="${pick === k}" ${counts[k] ? '' : 'aria-disabled="true" tabindex="-1" style="--c:' + v.c + ';opacity:.45;pointer-events:none"'}><i></i>${v.n}<b>${counts[k]}</b></a>`).join('')}</div>
      <div class="g-aside mt">
        <div>
          ${sec(pick ? `${stageName(pick)} — ${list.length} orders` : 'Past due — needs attention first')}
          ${table({ cols: [C.order, C.product, C.prop, C.stage, C.due, C.age], rows: list, href: (o) => `#/orders/${o.id}`, empty: pick ? `Nothing in ${stageName(pick)} right now. Pick another stage above, or click it again to go back to the past-due list.` : 'Nothing past due — the board is clean. Click a stage above to see what is moving through it.' })}
          <p class="small mt-sm">If one stage dominates the list above, that is a budget or staffing problem rather than a person problem.</p>
        </div>
        <div class="stack">
          ${card({ t: 'Today', d: 'Mon 08/03/2026 · every client', body: `<div class="list-rows">${[['inbox', 'Received', s.received, 'every client', 'brand', '#/reports'], ['checkc', 'Delivered', s.delivered, 'through every department', 'ok', '#/reports?tab=turnaround'], ['refresh', 'Still moving', s.moving, `of today’s ${s.received}, still in the pipeline`, 'info', '#/orders'], ['alert', 'Could not be placed', 32, 'waiting on a person', 'warn', '#/assign?tab=exceptions']].map(([ic, l, v, d, t, h]) => `<a class="lr" href="${h}" style="text-decoration:none"><span class="lr-ic ${t}">${icon(ic)}</span><div class="grow"><b>${l}</b><span>${d}</span></div><span class="mono strong" style="font-size:var(--text-lg)">${v}</span></a>`).join('')}</div>` })}
          ${card({ t: 'From the team', d: 'Handover notes, blockers and decisions', body: `<div class="list-rows">${D.updates.map((u) => `<div class="lr" style="align-items:flex-start">${avatar(u.who, { sm: true })}<div class="grow"><b>${person(u.who).n} ${chip(u.k, u.k === 'Blocked' ? 'danger' : u.k === 'Decision' ? 'brand' : 'neutral', false)}</b><span>${esc(u.t)}</span><span class="xs" style="display:block;margin-top:4px">${u.at}</span></div></div>`).join('')}</div>` })}
          ${card({ t: 'Worth a word', body: `<div class="list-rows"><div class="lr"><span class="lr-ic">${icon('sparkle')}</span><div class="grow"><b>Gowthami K — 3 years today</b><span>Joined RTS on 08/03/2023</span></div></div><div class="lr"><span class="lr-ic">${icon('award')}</span><div class="grow"><b>Pavan Kumar — birthday</b><span>Typing · India day shift</span></div></div></div>` })}
        </div>
      </div>`
    },
  })

  window.App.onTime = () => App.dialog({
    title: 'On time — 90.1% of 252 deliveries',
    body: `<div class="stack">${UI.bars([{ l: 'Inside the promise', v: 90.1, tone: 'ok', fig: '227' }, { l: 'Delivered late', v: 9.9, tone: 'bad', fig: '25' }])}<div class="kv-label">Where the time went</div>${UI.bars([{ l: 'Search', v: 88, tone: 'warn', fig: '22 late' }, { l: 'Typing', v: 12, fig: '3 late' }])}<p class="small">Against a target of 98% — 7.9 points short. Every late delivery is put down to the stage that actually overran.</p></div>`,
    foot: `${btn('Close', { v: 'outline', on: 'App.close()' })}${btn('Turnaround report', { href: '#/reports?tab=turnaround', on: 'App.close()' })}`,
  })

  App.route('orders', {
    title: 'Orders',
    render: (q) => {
      const base = visible()
      const groups = { late: (o) => standing(o) === 'late', soon: (o) => standing(o) === 'soon', risk: (o) => !!o.behind || standing(o) === 'paused', ok: (o) => standing(o) === 'ok', done: (o) => standing(o) === 'done' }
      const pill = q.pill || 'all'
      const rows = pill === 'all' ? base : base.filter(groups[pill])
      const sub = can('all') ? `Every order in ${D.company.name}. One owner per stage — a dashed circle means nobody holds it yet.` : `The ${base.length} orders you are on. Your account sees the orders you work; whoever runs your department can assign more.`
      return `${head({ title: 'Orders', sub, actions: [can('export') ? btn('Export', { v: 'outline', icon: 'download', on: "App.toast('orders-2026-08-03.csv — 24 rows')" }) : '', can('all') ? btn('New order', { href: '#/orders/new', icon: 'plus' }) : ''] })}
      <div class="toolbar">${searchBox('Search order #, property or client')}${seg([{ id: 'all', l: 'All', n: base.length }, { id: 'late', l: 'Past due', n: base.filter(groups.late).length, urgent: true }, { id: 'soon', l: 'Due < 4h', n: base.filter(groups.soon).length, urgent: true }, { id: 'risk', l: 'At risk', n: base.filter(groups.risk).length }, { id: 'ok', l: 'On track', n: base.filter(groups.ok).length }, { id: 'done', l: 'Delivered', n: base.filter(groups.done).length }], pill, 'orders', q, 'pill')}</div>
      ${can('all') ? `<div class="toolbar">${select('Product', ['All products', ...D.products.map((p) => p.code)])}${select('Client', ['All clients', ...D.clients.map((c) => c.code)])}${select('Department', ['All departments', ...D.departments.map((d) => d.n)])}${select('Staff', ['Everyone', ...D.staff.map((s) => s.n)])}</div>` : ''}
      <p class="count-line">Showing <b>${rows.length}</b> of <b>${base.length}</b> orders</p>
      ${table({ cols: [C.order, C.product, C.prop, C.stage, C.due, C.owners], rows, href: (o) => `#/orders/${o.id}`, empty: 'No orders match this filter. Clear the filter to see them all.', min: 1000, footNote: 'A red ring on an avatar means the same person is set to both type and check that order — self-review. Assignment blocks it on every order.' })}`
    },
  })

  App.route('orders/new', {
    title: 'New order', cap: 'all', nav: 'orders',
    render: () => `${head({ title: 'New order', parent: ['Orders', '#/orders'], sub: 'Everything on the right updates as you type — the due date, the coverage, and who would pick it up.' })}
    <div class="g-aside">
      <div class="stack">
        ${card({ t: 'Property', body: `<div class="tf-form-grid">${field('Address', input('Street, city', '611 Bedford St, Johnstown'))}${field('County', select('County', ['Cambria, PA', ...D.counties.map((c) => `${c.n}, ${c.st}`)], 'Cambria, PA'), 'It decides the recording conventions and which links the searcher gets.')}${field('Parcel ID', input('Optional', '', 'text', 'mono'))}</div>` })}
        ${card({ t: 'Order', body: `<div class="tf-form-grid">${field('Client', select('Client', D.clients.filter((c) => c.active).map((c) => [c.code, `${c.code} — ${c.n}`]), 'MGR'))}${field('Their file number', input('Optional', 'MGRPA-118204', 'text', 'mono'))}${field('Product', select('Product', D.products.map((p) => [p.code, `${p.code} — ${p.n}`]), 'PRLP'))}${field('Effective date (ET)', input('MM/DD/YYYY', '08/03/2026', 'text', 'mono'))}</div><div class="mt-sm">${field('Turnaround', `<div class="tf-segmented"><button class="tf-tab" aria-selected="true">Standard</button><button class="tf-tab">Priority${can('pricing') ? ' +$4.00' : ''}</button><button class="tf-tab">Rush${can('pricing') ? ' +$9.00' : ''}</button></div>`, 'Priority halves the promise, rush quarters it — never below 4 hours. The due date on the right follows.')}</div>` })}
        ${card({ t: 'Parties', d: 'Each name is indexed separately for the judgment and lien search. Put one name per box.', body: `<div class="tf-form-grid">${field('Buyer / borrower', input('Full name', 'Helen Marsh'))}${field('Seller', input('Full name'))}</div>` })}
        ${card({ t: 'Instructions to the searcher', body: textarea('Anything the abstractor needs to know — carried through verbatim') })}
      </div>
      <aside class="stack sticky">
        ${card({ t: 'Due', body: `<div class="stack-xs"><div class="mono strong" style="font-size:var(--text-lg)">08/04/2026 5:30 PM ET</div><div class="mono small">08/05/2026 3:00 AM IST</div><p class="small">24h from now — MGR × PRLP is 24h.</p></div>` })}
        ${card({ t: 'Coverage', body: `<div class="stack-sm"><div class="row-wrap">${chip('Recorder online from 1994', 'success')}${chip('Tax link missing', 'warning')}</div><a class="tf-link small" href="#/counties">Open County coverage</a></div>` })}
        ${card({ t: 'Who would pick it up', body: `<div class="list-rows">${D.stages.map((s, i) => `<div class="lr">${i === 1 ? `<span class="lr-ic warn">${icon('alert')}</span>` : avatar(['us', null, 'pn', 'ur', 'nb'][i], { sm: true })}<div class="grow"><b>${s.n}</b><span>${i === 1 ? '<span class="t-bad semi">nobody — everyone at their target</span>' : person(['us', null, 'pn', 'ur', 'nb'][i]).n}</span></div></div>`).join('')}</div><p class="small mt-sm">1 stage would land in the exception queue.</p>` })}
        ${can('pricing') ? card({ t: 'Price', body: `<dl class="tf-kv"><dt>PRLP</dt><dd class="mono">$29.00</dd><dt>Standard tier</dt><dd class="mono">$0.00</dd><dt>Total</dt><dd class="mono strong">$29.00</dd></dl>` }) : ''}
        ${btn('Create order', { cls: 'tf-btn--block tf-btn--lg', on: "App.toast('4193530-1 taken — due 08/04/2026 5:30 PM ET');location.hash='#/orders/4193512-1'" })}
        ${btn('Cancel', { v: 'ghost', cls: 'tf-btn--block', href: '#/orders' })}
      </aside>
    </div>`,
  })

  const track = (o) => {
    const idx = D.stageOrder[o.st] ?? (o.st === 'canc' ? -1 : D.stageOrder[Object.entries(o.a).filter(([, v]) => v).pop()?.[0]] ?? 0)
    return `<div class="track">${D.stages.map((s, i) => {
      const cls = o.st === 'sent' || i < idx ? 'done' : i === idx && o.st !== 'canc' ? 'now' : ''
      const p = o.a[s.k]
      return `<div class="stp ${cls}"><span class="ball">${cls === 'done' ? icon('check') : ''}</span><b>${s.n}</b><span>${p ? person(p).n : '<span class="t-bad">Unassigned</span>'}</span></div>`
    }).join('')}</div>`
  }

  App.route('orders/:id', {
    title: (p) => p.id, nav: 'orders',
    render: (q, p) => {
      const o = order(p.id)
      if (!o) return `${head({ title: 'That order is not here', sub: 'It may have been removed, or the link may be out of date.' })}${btn('Back to orders', { href: '#/orders', icon: 'left' })}`
      if (!can('all') && !Object.values(o.a).includes(me().id)) return `${head({ title: 'Not one of yours', parent: ['My work', '#/mywork'], sub: `${me().name} is not on any stage of ${o.id}.` })}${card({ body: `<div class="stack-sm"><p>Your account sees the orders you are working. If this one should be yours, whoever runs your department can assign it.</p><div>${btn('Back to my queue', { href: '#/mywork', icon: 'left' })}</div></div>` })}`
      const tab = q.tab || 'details'
      const cs = curStage(o)
      const mine = holder(o) === me().id
      const done = o.st === 'sent' || o.st === 'canc'
      const finish = done || D.statuses[o.st].g === 'exc' ? '' : mine ? btn(`Finish ${stageName(cs)}`, { icon: 'check', on: `App.toast('${stageName(cs)} finished — handed to the next stage')` }) : can('assign') ? btn(`Mark ${stageName(cs)} finished`, { v: 'outline', on: `App.toast('${stageName(cs)} finished — handed to the next stage')` }) : ''
      const c = UI.client(o.cl)
      const tabsList = [{ id: 'details', l: 'Details' }, { id: 'assignment', l: 'Assignment' }, { id: 'quality', l: 'Quality' }, { id: 'documents', l: 'Documents', n: 3 }, can('pricing') && { id: 'costs', l: 'Costs' }, { id: 'history', l: 'History' }, { id: 'notes', l: 'Notes', n: 2 }, { id: 'links', l: 'County links' }]
      const body = {
        details: () => `<div class="stack">
          ${o.st === 'search' && o.due < 0 ? alert('danger', 'This order cannot be delivered on time', `The stages still to run need <b>10.8h</b> of work and the deadline passed <b>${UI.dur(o.due)}</b> ago. Tell the client now, or move it to someone who can compress the remaining stages. Waiting does not make this better.`) : o.behind ? alert('warning', 'Behind its internal checkpoint', 'Still deliverable — 2h left against 1.6h of remaining work — but the slack is being spent.') : ''}
          ${o.flag ? alert('info', 'Clock paused', `${esc(o.flag)}. Time waiting on the client is not counted against the promise.`, '', 'pause') : ''}
          ${card({ t: 'Order', act: btn('Save', { v: 'outline', size: 'sm', on: "App.toast('Saved')", disabled: !can('all') && !mine }), body: `<div class="tf-form-grid">${field('Order no', input('', o.id, 'text', 'mono'))}${field('Product', select('Product', D.products.map((x) => x.code), o.pr))}${field('Client', input('', `${o.cl} — ${c.n}`))}${field('Borrower', input('not captured', o.bor))}${field('Effective date', input('MM/DD/YYYY', '07/28/2026', 'text', 'mono'))}${field('Parcel ID', input('not captured', '', 'text', 'mono'))}${can('pricing') ? field('Loan amount', input('', '$284,000.00', 'text', 'mono')) : ''}${field('Names run', input('', o.bor))}</div>${!can('all') && !mine ? `<div class="mt-sm">${alert('info', 'Editing is for whoever holds the current stage', `${o.id} is on ${stageName(cs)}, which is ${person(holder(o))?.n ?? 'nobody'}’s. You can edit again when it reaches a stage you hold.`)}</div>` : ''}` })}
          ${card({ t: 'Stage checkpoints', d: 'The 24-hour promise, divided between the departments after a 10% buffer.', body: `<div class="list-rows">${D.stages.map((s, i) => { const st = i < (D.stageOrder[o.st] ?? 0) || o.st === 'sent' ? 'done' : i === (D.stageOrder[o.st] ?? 0) ? 'now' : 'next'; const t = et(o.recv + [10.8, 13.2, 18.6, 20.8, 21.6][i]); return `<div class="lr"><span class="lr-ic ${st === 'done' ? 'ok' : st === 'now' ? (o.due < 0 ? 'bad' : 'info') : ''}">${icon(st === 'done' ? 'check' : st === 'now' ? 'clock' : 'flag')}</span><div class="grow"><b>${s.n}</b><span>${st === 'done' ? 'done' : st === 'now' ? (o.due < 0 ? `overdue — should have finished by ${t}` : `in progress — due by ${t}`) : `by ${t}`}</span></div><span class="mono small">${s.share}% · ${(21.6 * s.share / 100).toFixed(1)}h</span></div>` }).join('')}<div class="lr"><span class="lr-ic">${icon('shield')}</span><div class="grow"><b>Buffer</b><span>2.4h of slack before the client deadline at ${et(o.due)}</span></div></div></div>` })}
        </div>`,
        assignment: () => `<div class="stack">${o.self ? alert('danger', 'Self-review is blocked', `${person(o.a.typing).n} holds Typing and is also set for Typing QC. Nobody checks their own work — pick someone else from Typing QC.`) : ''}
          ${card({ t: 'Who owns each stage', act: can('assign') ? btn('Assign all', { v: 'outline', size: 'sm', on: 'App.assignAll()' }) : '', body: `<div class="list-rows">${D.stages.map((s) => `<div class="lr">${avatar(o.a[s.k], { self: o.self === s.k })}<div class="grow"><b>${s.n}</b><span>${o.a[s.k] ? person(o.a[s.k]).n : 'Unassigned'}${o.self === s.k ? ' · <span class="t-bad semi">also did the paired stage</span>' : ''}</span></div>${can('assign') ? `<select class="tf-select tf-select--sm" style="width:200px" aria-label="Assign ${s.n}" onchange="if(this.value.includes('did the'))App.selfDialog()"><option>${o.a[s.k] ? person(o.a[s.k]).n : '— assign —'}</option>${D.staff.filter((x) => x.dep.includes(s.dept)).map((x) => `<option>${x.n}${x.avail !== 'Available' ? ` (${x.avail.toLowerCase()})` : ''}${s.pair && o.a[s.pair] === x.id ? ' — did the ' + D.stages.find((y) => y.k === s.pair).n : ''}</option>`).join('')}</select>` : ''}</div>`).join('')}</div>` })}
          ${can('assign') ? `<div class="row-wrap">${btn('Try a self-review placement', { v: 'ghost', size: 'sm', on: 'App.selfDialog()' })}${btn('Try an over-target placement', { v: 'ghost', size: 'sm', on: 'App.overDialog()' })}</div>` : ''}</div>`,
        quality: () => `<div class="stack">${o.rated ? alert('success', 'Rated — every stage scored before delivery') : alert('warning', 'A rating is required before this order can be marked Sent', 'Scale: 1 Critical · 2 Non critical · 3 MIS · 4 Average · 5 Good. 1 is the worst outcome, 5 the best.', '', 'star')}
          ${card({ t: 'Rate the people on this order', d: `${Object.values(o.a).filter(Boolean).length} stages worked`, body: `<div class="list-rows">${['search', 'typing'].filter((k) => o.a[k]).map((k) => { const own = o.a[k] === me().id; return `<div class="lr" style="flex-wrap:wrap">${avatar(o.a[k])}<div class="grow"><b>${person(o.a[k]).n}</b><span>${stageName(k)} · ${o.rated ? chip('4.67 · Excellent', 'success') : chip('Not rated', 'neutral')}</span></div>${own ? `<span class="small t-bad semi">${stageName(k)} on ${o.id} is your own work, and nobody rates their own stage.</span>` : `<div class="row-wrap">${['Accuracy', 'Completeness', 'Formatting'].map((cr) => `<label class="tf-field" style="width:130px"><span class="tf-label xs">${cr}</span>${select(cr, ['—', '5 Good', '4 Average', '3 MIS', '2 Non critical', '1 Critical'])}</label>`).join('')}</div>`}</div>` }).join('')}</div>`, foot: btns(btn('Save ratings', { on: "App.toast('Ratings saved')" }), btn('Log a defect instead', { v: 'ghost' })) })}</div>`,
        documents: () => card({ t: 'Documents in the package', act: btns(btn('Upload', { v: 'outline', size: 'sm', icon: 'upload' }), btn('Add', { size: 'sm', icon: 'plus' })), pad: false, body: table({ cols: [{ l: 'Doc type', r: (d) => `<span class="semi">${d[0]}</span>` }, { l: 'Recorded', r: (d) => `<span class="mono">${d[1]}</span>` }, { l: 'Book/Page', r: (d) => `<span class="mono">${d[2]}</span>` }, { l: 'Instrument no', r: (d) => `<span class="mono">${d[3]}</span>` }, { l: 'Image', r: () => `<a class="tf-link" href="javascript:void 0">View</a>` }, { l: 'Extraction', r: (d) => chip(d[4], d[4] === 'Verified' ? 'success' : 'warning') }], rows: [['Deed', '03/14/2011', '4821/663', '2011-004417', 'Verified'], ['Mortgage', '03/14/2011', '4821/671', '2011-004418', 'Verified'], ['Satisfaction', '06/02/2019', '5310/112', '2019-011902', 'Needs review']] }) }),
        costs: () => card({ t: 'Pass-through costs', act: btn('Add cost', { size: 'sm', icon: 'plus' }), pad: false, body: table({ cols: [{ l: 'Date', r: (d) => `<span class="mono">${d[0]}</span>` }, { l: 'Type', r: (d) => d[1] }, { l: 'Paid by', r: (d) => d[2] }, { l: 'Amount', num: true, r: (d) => money(d[3]) }], rows: [['08/03/2026', 'County copy fees', 'Petty cash', 6.5]], footNote: `Search fee ${money(o.fee)} + costs $6.50 = <b>${money(o.fee + 6.5)}</b> · Costs are reimbursed at cost — no margin applied.` }) }),
        history: () => card({ t: 'Activity log', act: chip('Append-only', 'neutral', false), body: `<div class="timeline">${[[et(o.recv), 'Order received', `${o.cl} · ${o.pr}`], [et(o.recv), 'Due date set', `${o.cl} × ${o.pr} = 24h → ${et(o.due)}`], [et(o.recv + 0.1), 'Stages placed', 'Assignment engine placed 4 of 5 stages'], [et(o.recv + 6), 'Search started', o.a.search ? person(o.a.search).n : 'Nobody yet']].map(([t, w, d]) => `<div class="ev"><span class="t">${t}</span><span class="rail"></span><div class="body"><b>${w}</b>${d}</div></div>`).join('')}</div>` }),
        notes: () => card({ t: 'Internal notes', body: `<div class="stack-sm">${textarea('Add a note — visible to your team only')}<div>${btn('Add note', { size: 'sm', on: "App.toast('Note added')" })}</div><div class="list-rows mt-sm"><div class="lr" style="align-items:flex-start">${avatar('jr', { sm: true })}<div class="grow"><b>JP Ramesh · 2h ago</b><span>Luzerne recorder down since 11:00 — will retry the index at 6.</span></div></div><div class="lr" style="align-items:flex-start">${avatar('sk', { sm: true })}<div class="grow"><b>Ashok S · 4h ago</b><span class="t-bad">Defect: Book/Page transposed from the index on the 2011 mortgage.</span></div></div></div></div>` }),
        links: () => { const co = D.counties.find((x) => x.n === o.co) || D.counties[0]; return `<div class="stack">${Object.values(co.links).some((l) => l.s !== 'ok') ? alert('warning', 'The searcher is short of at least one link here', 'Fix it on County coverage so every order in this county gets it.', btn('Link monitor', { v: 'outline', size: 'sm', href: '#/linkcheck' })) : alert('success', 'All 4 links working as of the last check.')}${card({ t: `County research links — ${co.n}, ${co.st}`, body: `<div class="list-rows">${Object.entries(co.links).map(([k, l]) => `<div class="lr"><span class="lr-ic">${icon('link')}</span><div class="grow"><b>${k}</b><span>${l.err ? esc(l.err) : 'Opens the county portal in a new tab'}</span></div>${chip(...D.linkStates[l.s])}</div>`).join('')}</div>` })}</div>` },
      }[tab]
      return `${head({ title: o.prop, parent: ['Orders', '#/orders'], sub: `<span class="mono">${o.id}</span> · ${o.cl} · ${o.pr} · ${o.co}, ${o.state}`, actions: [status(o.st), btn('Open report', { v: 'outline', href: `#/commitment?order=${o.id}`, icon: 'file' }), finish] })}
      ${card({ body: track(o), cls: 'card-pad' })}
      <div class="g-aside mt">
        <div>${tabs(tabsList, tab, `orders/${o.id}`)}${body()}</div>
        <aside class="stack sticky">
          ${card({ t: 'Due', body: `${due(o, true)}<p class="small mt-sm">Promise: ${o.cl} × ${o.pr} — 24h, received ${et(o.recv)}.</p>` })}
          ${card({ t: 'Summary', body: `<dl class="tf-kv"><dt>Client</dt><dd>${c.n}</dd><dt>Product</dt><dd>${o.pr} — ${D.products.find((x) => x.code === o.pr).n}</dd><dt>Borrower</dt><dd>${esc(o.bor)}</dd><dt>County</dt><dd>${o.co}, ${o.state}</dd>${can('pricing') ? `<dt>Fee</dt><dd class="mono">${money(o.fee)}</dd>` : ''}<dt>In stage</dt><dd>${o.age}</dd></dl>` })}
          ${card({ t: 'People', body: `<div class="list-rows">${D.stages.map((s) => `<div class="lr">${avatar(o.a[s.k], { sm: true, self: o.self === s.k })}<div class="grow"><b>${s.n}</b><span>${o.a[s.k] ? person(o.a[s.k]).n : 'Unassigned'}</span></div></div>`).join('')}</div>` })}
        </aside>
      </div>`
    },
  })

  window.App.selfDialog = () => App.dialog({ title: 'That would be self-review', desc: '<b>Ashok S</b> did the Typing on this order, and nobody checks their own work. Pick someone else from Typing QC.', foot: btn('Pick someone else', { on: 'App.close()' }) })
  window.App.overDialog = () => App.dialog({ title: 'Damodaran M is at their target', desc: 'Damodaran M is at 34 of a 34 target today, so giving them this order as well puts them over it. The engine stops at the target, which is why it left this stage for a person; confirm to give it to them anyway, or pick someone with room.', body: UI.field('Why this person takes the stage', UI.textarea('A reason is recorded with the placement')), foot: `${btn('Pick someone else', { v: 'outline', on: 'App.close()' })}${btn('Give it to Damodaran M anyway', { on: "App.act('Typing QC → Damodaran M · 31 still need a person')" })}` })
  window.App.assignAll = () => App.dialog({ title: 'Assign the remaining stages', body: `<div class="list-rows">${[['Search QC', 'ln', '15/20'], ['Typing QC', 'ur', '17/35'], ['RTS', 'tr', '14/30']].map(([s, id, l]) => `<div class="lr">${avatar(id, { sm: true })}<div class="grow"><b>${s}</b><span>${person(id).n} — emptiest of the eligible at ${l}</span></div></div>`).join('')}</div>`, foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Assign these', { on: "App.act('3 stages assigned')" })}` })

  App.route('mywork', {
    title: 'My work',
    render: () => {
      const p = person(me().id) || person('us')
      const queue = D.orders.filter((o) => o.a.search === p.id && o.st === 'search' || (o.a[curStage(o)] === p.id && !['sent', 'canc'].includes(o.st)))
      const late = queue.filter((o) => standing(o) === 'late' || o.behind)
      return `${head({ title: `Good evening, ${p.n.split(' ')[0]}`, sub: `${p.dep.join(' · ') || 'No department'} · target ${p.cap} a day · ${p.shift} ${D.shifts[p.shift]} IST`, actions: [btn('Needs you · 2', { v: 'outline', icon: 'bell', on: 'App.notifications()' }), btn('My profile', { v: 'outline', href: `#/staff/${p.id}`, icon: 'user' })] })}
      <section class="tf-hero hero"><div class="stack-xs"><span class="tf-hero__eyebrow">Today — 08/03/2026 · In at 15:34 IST · still working</span><h2 class="tf-hero__title">${queue.length} on your desk. Start with ${queue[0]?.id ?? '—'} — it is due first.</h2><p class="tf-hero__text">Ordered by when it arrived. Your checkpoint is your department’s slice of the client’s promise, not the client deadline itself.</p></div>${btns(queue[0] ? btn(`Open ${queue[0].id}`, { cls: 'tf-btn--on-hero', href: `#/orders/${queue[0].id}` }) : '', btn('Start break', { v: 'ghost-inverse', on: "App.toast('Break started at 3:01 AM IST')" }), btn('Check out', { v: 'ghost-inverse', on: "App.toast('Checked out at 3:01 AM IST')" }))}</section>
      ${kpis({ l: 'On your desk', v: queue.length, hint: 'still to finish', icon: 'inbox' }, { l: 'Finished today', v: p.done, hint: p.done + queue.length ? `${Math.round((p.done / (p.done + queue.length)) * 100)}% of what you were given` : 'nothing given to you today', icon: 'checkc', tone: 'ok' }, { l: 'Running late', v: late.length, hint: 'past an internal checkpoint', icon: 'alert', tone: late.length ? 'warn' : undefined }, { l: 'Room left today', v: Math.max(0, p.cap - p.load), hint: `of a ${p.cap} target`, icon: 'target', on: 'App.daySize()' })}
      ${late.length ? `<div class="mt">${alert('warning', `${late.length} of yours ${late.length > 1 ? 'are' : 'is'} behind where it should be`, 'Tell whoever runs your department now, not at the end of the shift.')}</div>` : ''}
      <div class="g-aside mt">
        <div>
          ${sec(`Your queue — ${queue.length} to do`, '<span class="small"><span class="tf-kbd">j</span> <span class="tf-kbd">k</span> to move, <span class="tf-kbd">Enter</span> to open</span>')}
          ${table({ cols: [{ l: 'Order', r: (o) => `<div class="mono semi">${o.id}</div><span class="tf-cell-sub">arrived ${UI.clock12(UI.at(o.recv))} ET</span>` }, { l: 'Client', r: (o) => `<span class="semi">${o.cl}</span><span class="tf-cell-sub">${o.pr}</span>` }, { l: 'Your stage', r: (o) => `${status(curStage(o) === 'search' ? 'search' : o.st)}<div class="xs mt-sm ${o.due < 3 ? 't-bad semi' : ''}">${o.due < 3 ? 'past your checkpoint' : `by ${UI.clock12(UI.at(o.recv + 10.8))} ET`}</div>` }, C.prop, C.due, { l: '', r: (o) => btn('Open', { size: 'sm', href: `#/orders/${o.id}` }) }], rows: queue, href: (o) => `#/orders/${o.id}`, empty: 'Everything assigned to you today is done. New work appears here the moment it is assigned to you.' })}
          ${sec('Finished today', `<span class="small">${p.done} stages</span>`)}
          ${table({ cols: [{ l: 'Order', r: (r) => `<span class="mono semi">${r[0]}</span>` }, { l: 'Stage', r: (r) => r[1] }, { l: 'Finished (ET)', r: (r) => `<span class="mono">${r[2]}</span>` }, { l: 'Against budget', r: (r) => chip(r[3], r[3] === 'inside' ? 'success' : 'warning') }], rows: [['4192410-1', 'Search', '4:52 PM', 'inside'], ['4192321-1', 'Search', '3:10 PM', 'inside'], ['4192033-2', 'Search', '2:30 PM', 'over by 40m'], ['4193502-1', 'Search', '1:45 PM', 'inside']] })}
        </div>
        <aside class="stack">
          ${card({ t: 'Your quality', d: 'Last 30 days', body: `<div class="row" style="gap:var(--space-5)"><div class="ring" style="--v:92"><div><b>${p.q ?? 4.62}</b><span class="xs">of 5</span></div></div><div class="stack-xs small"><span><b>34</b> pieces checked</span><span><b>92%</b> with no issue</span><span><b>1</b> thing came up twice</span><a class="tf-link" href="#/myperf">All of it</a></div></div>` })}
          ${card({ t: 'Leave you have left', act: btn('Apply', { v: 'outline', size: 'sm', href: '#/leave' }), body: `<div class="list-rows">${D.balances.map((b) => `<div class="lr"><div class="grow"><b>${b.t}</b><span>${b.taken} taken · ${b.pending} pending</span></div><span class="mono strong">${b.left}</span></div>`).join('')}</div>` })}
          ${card({ t: 'What you wrote', act: btn('Add an update', { v: 'outline', size: 'sm', icon: 'plus' }), body: `<p class="small">Nothing yet. A handover note written today is the thing that saves someone an hour tomorrow.</p>` })}
          ${card({ t: 'Around the team', body: `<div class="list-rows">${D.updates.slice(0, 2).map((u) => `<div class="lr" style="align-items:flex-start">${avatar(u.who, { sm: true })}<div class="grow"><b>${person(u.who).n}</b><span>${esc(u.t)}</span></div></div>`).join('')}</div>` })}
        </aside>
      </div>`
    },
  })
  window.App.daySize = () => App.dialog({ title: 'How your day is sized', body: `<dl class="tf-kv"><dt>Your target</dt><dd class="mono">19</dd><dt>Carried in</dt><dd class="mono">5</dd><dt>Given to you today</dt><dd class="mono">10</dd><dt>Room left</dt><dd class="mono strong">4</dd></dl><p class="small mt-sm">The target is a limit the assignment run respects, not a quota you are measured against.</p>`, foot: btn('Close', { on: 'App.close()' }) })

  App.route('myperf', {
    title: 'How I’m doing',
    render: () => {
      const p = person(me().id)
      if (!p || !p.dep.length) return `${head({ title: 'How I’m doing' })}${empty('star', 'You are not in a department', 'Scores are kept for people who work a stage. Company admins see everyone’s under Reports › Quality.')}`
      return `${head({ title: 'How I’m doing', sub: `${p.dep.join(', ')} · Last 30 days`, actions: [btn('My profile', { v: 'outline', href: `#/staff/${p.id}` })] })}
      ${kpis({ l: 'Today', v: `${p.done} of ${p.cap}`, hint: 'stages done', icon: 'checkc' }, { l: 'Your score', v: p.q ?? '4.62', hint: 'out of 5 — in line with everyone here', icon: 'star', tone: 'ok' }, { l: 'Work checked', v: 34, hint: 'pieces a colleague reviewed', icon: 'eye' }, { l: 'No issues found', v: '94%', hint: 'of the checks', icon: 'shield' }, { l: 'Keeps happening', v: 1, hint: 'the same issue more than once', icon: 'refresh', tone: 'warn' }, { l: 'Finished in time', v: '88%', hint: 'others doing the same: 86%', icon: 'clock' })}
      <div class="g2 mt">
        ${card({ t: 'Your score, week by week', d: 'Average of every mark, 0–5', body: spark(D.qcWeeks.map((v) => v - 0.2), { min: 4, max: 5, labels: ['Jun 8', 'Jun 15', 'Jun 22', 'Jun 29', 'Jul 6', 'Jul 13', 'Jul 20', 'Jul 27'] }) })}
        ${card({ t: 'What to improve', d: '1 thing came up more than once', body: `<div class="stack-sm"><div class="tf-alert tf-alert--warning">${icon('flag')}<div><div class="tf-alert__title">County name omitted from the property address</div><div class="tf-alert__description">2 times in the last 30 days · on 4192033-2 and 4191877-1. What to do next: read the address back against the order before you finish Search.</div></div></div><div class="kv-label">Where marks come off</div>${bars([{ l: 'Accuracy', v: 96, fig: '4.81' }, { l: 'Completeness', v: 90, fig: '4.52', tone: 'warn' }, { l: 'Formatting', v: 94, fig: '4.70' }])}</div>` })}
      </div>
      ${sec('How long your work takes')}
      ${card({ body: `${bars([{ l: 'Search median', v: 82, budget: 100, fig: '8.9h of 10.8h' }, { l: 'Over budget', v: 12, tone: 'warn', fig: '12% of stages' }])}<p class="small mt-sm">The budget is your department’s slice of the client’s promise — set under Turnaround &amp; SLA, not by you.</p>` })}`
    },
  })

  App.route('assign', {
    title: 'Assignment', cap: 'assign',
    render: (q) => {
      const tab = q.tab || 'live'
      const s = D.stats
      const T = {
        live: () => `${alert('info', `Assigning as orders arrive — ${s.arrived} so far today`, 'Between 8 and 12 an hour. Each one is placed across all 5 stages the moment it lands, so nothing waits for a person to start a batch.', `${UI.chip('Running', 'success')}${btn('Rules', { v: 'outline', size: 'sm', href: '#/assign?tab=rules' })}`, 'play')}
          <div class="mt">${kpis({ l: 'Arrived today', v: s.arrived, hint: 'across 9 hours', icon: 'inbox' }, { l: 'Placed', v: s.placed, hint: `of ${s.stages} stages`, icon: 'checkc', tone: 'ok' }, { l: 'Exceptions', v: 32, hint: 'waiting on a person', icon: 'alert', tone: 'warn', href: '#/assign?tab=exceptions' }, { l: 'Self-review avoided', v: 6, hint: 'rule working silently', icon: 'shield' })}</div>
          <div class="g-aside mt"><div>${sec('Most recent orders', '<span class="small">Click one to see why it went where it did</span>')}${table({ cols: [{ l: 'Order', r: (o) => `<span class="mono semi">${o.id}</span>` }, { l: 'Arrived', r: (o) => `<span class="mono">${UI.clock12(UI.at(o.recv))} ET</span>` }, { l: 'Product', r: (o) => o.pr }, { l: 'State', r: (o) => o.state }, ...D.stages.map((st) => ({ l: st.n, r: (o) => (o.a[st.k] ? `<div class="row">${avatar(o.a[st.k], { sm: true })}<span class="small">${person(o.a[st.k]).n.split(' ')[0]}</span></div>` : chip('unplaced', 'warning', false)) }))], rows: D.orders.filter((o) => !['sent', 'canc'].includes(o.st)).slice(8, 15), min: 1100, href: () => 'javascript:App.trace()' })}</div>
          ${card({ t: 'Arrivals by hour, ET', body: `<div class="cols">${D.hourly.map((v, i) => `<div class="c"><span class="v">${v}</span><i style="height:${v * 9}px"></i><span>${9 + i}</span></div>`).join('')}</div>` })}</div>`,
        exceptions: () => `${alert('danger', '32 stages could not be placed', 'Out of 450 across 90 orders. Everything else went out automatically as it arrived — these are the only ones waiting on a person. Doc Req is not assigned here — it is given out only when an order enters it.', btn('Change the rules', { v: 'outline', size: 'sm', href: '#/assign?tab=rules' }))}
          ${sec('Grouped by why — fixing the cause clears the whole group')}
          ${card({ t: `Everyone at their daily target ${chip('32 stages', 'warning', false)}`, d: 'Search QC ×15, Typing ×12, Typing QC ×4, Search ×1. Raising a target or adding someone to the department clears all of these.', act: btn('Capacity', { v: 'outline', size: 'sm', href: '#/assign?tab=capacity' }), pad: false, body: table({ cols: [{ l: 'Order', r: (r) => `<div class="mono semi">${r[0]}</div><span class="tf-cell-sub">${r[1]} · ${r[2]}</span>` }, { l: 'Stage', r: (r) => `<span class="semi">${r[3]}</span>` }, { l: 'Product', r: (r) => r[4] }, { l: 'What you can do', r: (r) => `<div class="row">${select(`Assign ${r[0]} ${r[3]} manually`, ['— assign anyway —', 'Lalitha N — 15/20', 'Keerthi B — over target', 'Satheesh N (on leave)'])}${btn('Place', { size: 'sm', on: 'App.overDialog()' })}</div>` }], rows: D.exceptions[0].rows, footNote: '<a class="tf-link" href="javascript:void 0">Show 27 more of the same kind</a>' }) })}`,
        capacity: () => `${alert('danger', '6 people are at their target with orders still arriving', 'Raising a target or bringing someone in clears it from now on — it does not re-place what already failed.')}
          <div class="g2 mt">${card({ t: 'Per person — target against today’s load', body: bars(D.staff.filter((x) => x.cap && x.avail === 'Available').slice(0, 12).map((x) => ({ l: x.n, v: (x.load / x.cap) * 100, tone: x.load >= x.cap ? 'bad' : x.load / x.cap > 0.75 ? 'warn' : '', fig: `${x.load} / ${x.cap}` }))) })}
          ${card({ t: 'Load through the day, by hour ET', body: bars([62, 68, 71, 77, 82, 88, 91, 93, 95].map((v, i) => ({ l: `${9 + i}:00`, v, tone: v > 90 ? 'bad' : v > 75 ? 'warn' : 'ok', fig: `${v}%` }))) })}</div>
          ${sec('Availability today', can('people') ? btn('Edit staff', { v: 'outline', size: 'sm', href: '#/company?tab=staff' }) : '')}
          ${table({ cols: [{ l: 'Staff', r: (x) => who(x.id) }, { l: 'Departments', r: (x) => x.dep.join(', ') }, { l: 'Target', num: true, r: (x) => x.cap }, { l: 'Load', num: true, r: (x) => x.load }, { l: 'Room', num: true, r: (x) => Math.max(0, x.cap - x.load) }, { l: 'Status', r: (x) => chip(x.avail, x.avail === 'Available' ? 'success' : x.avail === 'On leave' ? 'danger' : 'warning') }], rows: D.staff.filter((x) => x.dep.length) })}`,
        rules: () => `${alert('info', 'Applied in order, top to bottom — each one narrows who is left', 'Blocks remove people and make an exception if nobody is left. Routes and Covers narrow the pool for orders that match. Prefers only decides who is picked first.', btn('Add rule', { size: 'sm', icon: 'plus', on: 'App.ruleEditor()' }))}
          <div class="mt">${card({ t: 'Rules', d: '8 of 8 on', pad: false, body: `<div class="tf-list" style="border:0;border-radius:0">${D.rules.map((r, i) => `<div class="tf-item"><span class="tf-item__media mono strong">${i + 1}</span><div class="tf-item__content"><div class="tf-item__title row-wrap">${r.n} ${chip(r.k, r.k === 'Blocks' ? 'danger' : r.k === 'Prefers' ? 'success' : 'brand', false)} ${r.lock ? chip('Locked', 'neutral', false) : ''}</div><div class="tf-item__description">When <b>${r.when}</b> → ${r.then}</div><div class="xs">Today: ${r.eff}</div></div>${btn('', { v: 'ghost', icon: 'more', label: `Actions for ${r.n}`, cls: 'tf-btn--icon', on: r.lock ? `App.toast('${r.n} cannot be switched off.','info')` : 'App.ruleEditor()' })}</div>`).join('')}</div>`, foot: `<p class="small"><b>Department membership</b> and <b>self-review</b> cannot be switched off — that would let the system do something it should never do. <b>Fill the emptiest first</b> is locked because there has to be some way to choose between two equally eligible people.</p>` })}</div>
          <div class="g2 mt">${card({ t: 'When the engine runs', body: `<div class="stack-sm">${field('Trigger', '<div class="tf-segmented"><button class="tf-tab" aria-selected="true">As each order arrives</button><button class="tf-tab">Every hour</button><button class="tf-tab">Manual</button></div>')}${field('If a rule changes', '<div class="tf-segmented"><button class="tf-tab" aria-selected="true">New orders only</button><button class="tf-tab">Re-run today’s</button></div>')}</div>` })}${card({ t: 'Test a change before it goes live', body: `<p class="small">Run today’s 90 orders through the rules as they stand, and see what would change. Nothing is saved.</p>`, foot: btns(btn('Dry run against today', { on: 'App.dialog({title:\'Dry run — nothing was changed\',body:UI.kpis({l:\'Would place\',v:420,hint:\'of 450 stages\'},{l:\'Would leave unplaced\',v:30,hint:\'2 fewer than now\'})})' }), btn('Rule change history', { v: 'ghost' })) })}</div>`,
        levels: () => `<div class="toolbar">${UI.seg(D.levels.map((l, i) => ({ id: String(i), l: l.n, n: l.members.length })), q.lvl || '0', 'assign', { tab: 'levels' }, 'lvl')}${btn('New level', { v: 'outline', size: 'sm', icon: 'plus' })}</div>
          ${alert('warning', '2 gaps nobody covers', 'Killingworth, CT and the 40Y product in GA have nobody qualified at any level.', btn('See the gaps', { v: 'outline', size: 'sm' }))}
          ${(() => { const l = D.levels[+(q.lvl || 0)]; return `<div class="g-aside mt">${card({ t: l.n, d: l.note, body: `<div class="stack"><div><div class="kv-label">Products · ${l.products.length} of 10</div><div class="chip-row mt-sm">${D.products.map((p) => `<button class="tf-toggle tf-toggle--outline" aria-pressed="${l.products.includes(p.code)}">${p.code}</button>`).join('')}</div></div><div><div class="kv-label">States and counties</div><p class="mt-sm">${l.states}</p></div><p class="small">Levels govern <b>Search and Search QC</b> only.</p></div>`, foot: btn('Delete level', { v: 'destructive', size: 'sm', on: `App.dialog({title:'${l.n} is in use',desc:'${l.members.length} people are on it. Removing a level out from under somebody would silently widen what they can be given. Move them first.',foot:UI.btn('OK',{on:'App.close()'})})` }) })}${card({ t: `Who is on ${l.n}`, body: `<div class="list-rows">${l.members.map((m) => `<div class="lr">${avatar(m, { sm: true })}<div class="grow"><b>${person(m).n}</b><span>${person(m).dep.join(', ')}</span></div></div>`).join('')}</div>`, foot: select('Add somebody', ['Add somebody…', ...D.staff.filter((x) => x.dep.includes('Search') || x.dep.includes('Search QC')).map((x) => x.n)]) })}</div>` })()}`,
      }
      return `${head({ title: 'Assignment', sub: `Orders arrive through the day and are placed automatically. <b>32</b> need a person.`, actions: [btn('Re-run', { v: 'outline', icon: 'refresh', on: "App.toast('Re-run — 0 placed, 32 exceptions','info')" })] })}${tabs([{ id: 'live', l: 'Live' }, { id: 'exceptions', l: 'Exceptions', n: 32, tone: 'danger' }, { id: 'capacity', l: 'Capacity' }, { id: 'rules', l: 'Rules' }, { id: 'levels', l: 'Levels', n: 2 }], tab, 'assign')}${T[tab]()}`
    },
  })
  window.App.trace = () => App.dialog({ title: 'How 4193512-1 was assigned', wide: true, body: `<div class="stack-sm">${[['Search', [['department membership', '8 → 7'], ['state and county coverage', '7 → 5'], ['availability', '5 → 5'], ['daily target', '5 → 3'], ['emptiest', 'Uma Sankar at 14/19']]], ['Search QC', [['department membership', '5 → 4'], ['availability', '4 → 3'], ['daily target', '3 → 1'], ['emptiest', 'Mamatha A at 22/23']]], ['Typing', [['department membership', '7 → 6'], ['availability', '6 → 5'], ['emptiest', 'Pavan Kumar at 15/16']]]].map(([st, steps]) => `<div class="tf-card card-pad"><b>${st}</b><div class="list-rows mt-sm">${steps.map(([r, n]) => `<div class="lr">${chip(r, 'brand', false)}<span class="grow small"></span><span class="mono small">${n}</span></div>`).join('')}</div></div>`).join('')}</div>`, foot: `${btn('Close', { v: 'outline', on: 'App.close()' })}${btn('Open rules', { href: '#/assign?tab=rules', on: 'App.close()' })}` })
  window.App.ruleEditor = () => App.dialog({ title: 'New rule', wide: true, body: `<div class="stack-sm">${field('Name', input('e.g. Alaska searches to the courthouse pair'))}${field('What it does', '<div class="tf-segmented"><button class="tf-tab" aria-selected="true">Routes — only these people may take it</button><button class="tf-tab">Blocks — nobody may take it</button><button class="tf-tab">Prefers — pick these first</button></div>')}<div class="tf-form-grid">${field('Stage', select('Stage', ['Any stage', ...D.stages.map((s) => s.n)]))}${field('Product', select('Product', ['Any product', ...D.products.map((p) => p.code)]))}${field('State', select('State', ['Any state', 'AK', 'CT', 'GA', 'KY', 'PA', 'TN']))}</div>${field('Who it routes to', `<div class="chip-row">${D.staff.filter((x) => x.dep.includes('Search')).map((x) => `<button class="tf-toggle tf-toggle--outline">${x.n}</button>`).join('')}</div>`, 'Tick the people this rule allows. Narrowing it to nobody is how an order ends up with nowhere to go.')}${UI.alert('warning', 'Nobody is ticked', 'Every order this matches would become an exception. Tick at least one person, or make it a Blocks rule if that is what you mean.')}<p class="small">Matches <b>0</b> of today’s 90 orders.</p></div>`, foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Dry run', { v: 'secondary' })}${btn('Create rule', { on: "App.act('Rule created')" })}` })

  App.route('intake', {
    title: 'Order intake', cap: 'all',
    render: () => `${head({ title: 'Order intake', sub: `Mail arriving at <span class="mono">${D.company.mailbox}</span>`, actions: [btn('Mailbox settings', { v: 'outline', icon: 'settings' }), btn('Manual order', { href: '#/orders/new', icon: 'plus' })] })}
    ${alert('info', 'Nothing is created automatically', 'We read the message and its attachments and fill the order for you. A person confirms before it becomes work — an address misread from an email is the failure this step exists to prevent.', '', 'mail')}
    <div class="stack mt">${D.mails.map((m) => card({
      t: esc(m.subj), d: `${m.from} · ${UI.clock12(UI.at(-m.ago))} ET · ${UI.dur(m.ago)} ago`,
      act: chip(m.state, m.state === 'Ready' ? 'success' : m.state === 'Duplicate' ? 'neutral' : 'warning'),
      body: `<div class="stack-sm">${m.files.length ? `<div class="chip-row">${m.files.map(([f, s]) => `<span class="tf-badge tf-badge--outline">${icon('file')}${f} · ${s}</span>`).join('')}</div>` : ''}${m.note ? `<p class="small">${m.note}</p>` : ''}<div class="kv-grid">${m.read.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</div></div>`,
      foot: btns(m.state === 'Ready' ? btn('Review & create order', { href: '#/orders/new?mail=1' }) : m.state === 'Matches an order' ? btn(`Attach to ${m.order}`, { href: `#/orders/${m.order}` }) : btn('Keep as duplicate', { v: 'secondary', on: "App.toast('Kept as a duplicate — no order created','info')" }), btn('Dismiss', { v: 'ghost', on: "App.toast('Dismissed — it stays in the mailbox, not in the queue','info')" })),
    })).join('')}</div>`,
  })

  App.route('commitment', {
    title: 'Commitment report',
    render: (q) => {
      const list = visible().filter((o) => o.st !== 'canc')
      if (!list.length) return `${head({ title: 'Commitment report' })}${empty('file', 'No order to build from', 'You are not on any order, so there is none to build a commitment from.')}`
      const o = order(q.order) && list.includes(order(q.order)) ? order(q.order) : list[0]
      const tab = q.tab || 'capture'
      const c = UI.client(o.cl)
      const editable = can('all') || holder(o) === me().id
      return `${head({ title: 'Commitment report', sub: 'The commitment a client receives, built from the completed order’s own fields.', actions: [btn('Download PDF', { v: 'outline', icon: 'download', on: "App.toast('Commitment ready to send')" })] })}
      ${tabs([{ id: 'capture', l: 'Capture' }, { id: 'preview', l: 'Preview' }, { id: 'documents', l: 'Documents' }], tab, 'commitment', { order: o.id }, 'tab')}
      ${tab === 'capture' ? card({ t: 'Which order', body: `<div class="tf-form-grid">${field('Order', select('Order', list.map((x) => [x.id, `${x.id} — ${x.pr} — ${x.prop}`]), o.id))}${field('Product', input('', `${o.pr} — ${D.products.find((p) => p.code === o.pr).n}`))}</div><div class="stack-sm mt-sm">${field('Vesting', `<textarea class="tf-textarea" placeholder="not captured — who holds title" ${editable ? '' : 'disabled'}>Helen Marsh, a single woman, by deed dated 03/14/2011</textarea>`, editable ? '' : `Editing what the search found is for whoever holds ${stageName(curStage(o))} while the order is there.`)}${field('Legal description', `<textarea class="tf-textarea" placeholder="not captured — lot, block, plan and recording reference" ${editable ? '' : 'disabled'}>Lot 14, Block C, Moxham Plan, recorded in Plan Book 12, Page 88</textarea>`)}</div>` })
        : tab === 'preview' ? `<div class="slip">${card({ t: `${o.pr} — ${o.id}`, act: chip(c.n, 'brand', false), body: `<dl class="tf-kv"><dt>Order number</dt><dd class="mono">${o.id}</dd><dt>Client</dt><dd>${c.n}</dd><dt>Product</dt><dd>${D.products.find((p) => p.code === o.pr).n}</dd><dt>Property</dt><dd>${esc(o.prop)}</dd><dt>County</dt><dd>${o.co}, ${o.state}</dd><dt>Received</dt><dd class="mono">${et(o.recv)}</dd><dt>Due</dt><dd class="mono">${et(o.due)}</dd>${can('pricing') ? `<dt>Fee</dt><dd class="mono">${money(o.fee)}</dd>` : ''}<dt>Vesting</dt><dd>Helen Marsh, a single woman, by deed dated 03/14/2011</dd><dt>Legal description</dt><dd>Lot 14, Block C, Moxham Plan, Plan Book 12, Page 88</dd></dl>` })}</div>`
          : card({ t: 'Documents in the package', body: `<div class="list-rows">${[['Search package', 1], ['Vesting deed', 1], ['Open mortgages', 1], ['Judgment and lien report', 0], ['Tax status', 0], ['Cover letter', 0]].map(([d, r]) => `<div class="lr"><span class="lr-ic ${r ? 'ok' : ''}">${icon(r ? 'check' : 'clock')}</span><div class="grow"><b>${d}</b><span>${r ? 'Ready to send' : 'Waiting on an earlier stage'}</span></div>${chip(r ? 'Ready' : 'Pending', r ? 'success' : 'neutral')}</div>`).join('')}</div>` })}`
    },
  })
})()
