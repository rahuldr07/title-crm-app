(() => {
  const { icon, esc, money, money0, avatar, btn, btns, head, sec, kpis, card, alert, table, tabs, seg, chip, searchBox, select, field, input, textarea, client } = UI
  const can = (c) => App.can(c)
  const stTone = { New: 'neutral', Contacted: 'brand', Interested: 'warning', 'Not now': 'neutral', Won: 'success', Lost: 'danger' }
  const open = (l) => !['Won', 'Lost', 'Not now'].includes(l.st)
  const follow = (l) => !['Won', 'Lost'].includes(l.st) && (l.flag || (open(l) && l.days >= 14))
  const idle = (d) => (d === 0 ? 'today' : `${d} day${d === 1 ? '' : 's'} ago`)
  const idleTone = (l) => (!open(l) ? '' : l.days >= 30 ? 't-bad semi' : l.days >= 14 ? 't-warn semi' : '')
  const invTone = { Draft: 'neutral', Open: 'brand', 'Part paid': 'warning', Overdue: 'danger', Paid: 'success', Credited: 'success', Void: 'neutral' }
  const out = (i) => i.amt - i.paid - (i.credited || 0)

  App.route('leads', {
    title: 'Leads', cap: 'pricing',
    render: (q) => {
      const pill = q.pill || 'all'
      const f = { all: () => true, follow, open, New: (l) => l.st === 'New', Contacted: (l) => l.st === 'Contacted', Interested: (l) => l.st === 'Interested', 'Not now': (l) => l.st === 'Not now', Won: (l) => l.st === 'Won', Lost: (l) => l.st === 'Lost' }
      const rows = D.leads.filter(f[pill])
      const fl = D.leads.filter(follow)
      return `${head({ title: 'Leads', sub: 'Firms you are trying to win. A lead that has gone quiet is the point of this screen.', actions: [btn('Import', { v: 'outline', icon: 'upload' }), btn('Add lead', { href: '#/leads/new', icon: 'plus' })] })}
      ${fl.length ? alert('warning', `${fl.length} leads need following up`, `${fl.filter((l) => l.flag).length} flagged by hand, and ${fl.filter((l) => !l.flag).length} that have simply gone quiet — no contact in over 14 days. There are no due dates to keep up to date; a lead turns amber on its own.`, btn('Show them', { v: 'outline', size: 'sm', href: '#/leads?pill=follow' })) : ''}
      <div class="mt">${kpis({ l: 'Open leads', v: D.leads.filter(open).length, hint: 'New, Contacted or Interested', icon: 'target' }, { l: 'Need following up', v: fl.length, hint: 'flagged or gone quiet', icon: 'clock', tone: 'warn', href: '#/leads?pill=follow' }, { l: 'Open pipeline', v: money0(D.leads.filter(open).reduce((a, l) => a + (l.deal || 0), 0)), hint: 'a year of work, if every one is won', icon: 'dollar' }, { l: 'Won this quarter', v: 1, hint: 'Keystone Valley Abstract', icon: 'award', tone: 'ok' })}</div>
      <div class="toolbar mt">${searchBox('Search company or contact')}${seg([{ id: 'all', l: 'All', n: D.leads.length }, { id: 'follow', l: 'Needs follow-up', n: fl.length, urgent: true }, { id: 'open', l: 'Open', n: D.leads.filter(open).length }, ...['New', 'Contacted', 'Interested', 'Not now', 'Won', 'Lost'].map((s) => ({ id: s, l: s, n: D.leads.filter((l) => l.st === s).length }))], pill, 'leads', q, 'pill')}</div>
      ${table({ cols: [
        { l: 'Company', r: (l) => `<div class="semi">${esc(l.co)}</div><span class="tf-cell-sub">${l.contacts} contacts · ${l.notes} notes</span>` },
        { l: 'Main contact', r: (l) => `<div>${esc(l.contact || '—')}</div><span class="tf-cell-sub">${esc(l.email)}</span>` },
        { l: 'Location', r: (l) => esc(l.loc || '—') },
        { l: 'Status', r: (l) => chip(l.st, stTone[l.st]) },
        { l: 'Last contact', r: (l) => `<div class="mono">${l.last}</div><span class="tf-cell-sub ${idleTone(l)}">${idle(l.days)}</span>` },
        { l: 'Deal value', num: true, r: (l) => (l.deal ? money0(l.deal) : '—') },
        { l: 'Follow up', r: (l) => (l.flag && follow(l) ? chip('Flagged', 'danger') : follow(l) ? chip('Gone quiet', 'warning') : '—') },
      ], rows, href: (l) => `#/leads/${l.id}`, min: 1000, empty: 'No leads match this filter.', footNote: 'Amber after 14 days without contact, red after 30. Won, lost and “not now” leads are left alone.' })}`
    },
  })

  App.route('leads/new', {
    title: 'Add a lead', cap: 'pricing', nav: 'leads',
    render: () => `${head({ title: 'Add a lead', parent: ['Leads', '#/leads'], sub: 'A company, someone to call, and what you already know. The note starts the follow-up clock.' })}
    <div class="g-aside"><div class="stack">
      ${card({ t: 'Company', body: `<div class="tf-form-grid">${field('Company name', input('e.g. Ridgeline Title Services'))}${field('Location', input('City, state'))}${field('Status', select('Status', ['New', 'Contacted', 'Interested', 'Not now']))}${field('Deal value (USD)', input('A year of work, optional', '', 'text', 'mono'))}</div>` })}
      ${card({ t: 'Someone to contact', d: 'One is enough to start. Add the orders desk and whoever signs once you know who they are.', body: `<div class="tf-form-grid">${field('Contact name', input())}${field('Role', input('e.g. places the orders'))}${field('Email', input('', '', 'email'))}${field('Phone', input('', '', 'tel', 'mono'))}</div>` })}
      ${card({ t: 'What you know so far', body: `<div class="stack-sm">${textarea('How you came across them, what was said, what you promised')}<div class="chip-row">${['Cold email sent', 'Inbound enquiry through the website', 'Referred by an existing client', 'Met at a conference', 'Called in'].map((p) => `<button class="tf-toggle tf-toggle--outline">${p}</button>`).join('')}</div><p class="small">This becomes the first note. The follow-up clock runs from it, so a lead with nothing recorded is a lead nobody will chase.</p></div>` })}
    </div><aside class="stack sticky">
      ${card({ t: 'Owner', body: field('Who will chase it', select('Owner', ['Harry Whitfield', 'Ashok S', 'Nobody yet'])) })}
      ${card({ t: 'Follow-up', body: `<label class="tf-choice-card"><input type="checkbox" class="tf-check"><span><b>Flag it now</b><br><span class="small">Surfaces it immediately rather than waiting for it to go quiet.</span></span></label><p class="small mt-sm">Otherwise it turns amber after 14 days with no note, red after 30. Nothing to schedule.</p>` })}
      ${card({ t: 'Check', body: `<div class="list-rows">${[['Company named', 0], ['Someone to reach', 0], ['First note written', 0], ['Not a duplicate', 1]].map(([t, ok]) => `<div class="lr"><span class="lr-ic ${ok ? 'ok' : ''}">${icon(ok ? 'check' : 'clock')}</span><b class="grow small">${t}</b></div>`).join('')}</div>` })}
      ${btn('Add lead', { cls: 'tf-btn--block tf-btn--lg', on: "App.toast('Lakeshore Land Title added');location.hash='#/leads/l8'" })}${btn('Cancel', { v: 'ghost', cls: 'tf-btn--block', href: '#/leads' })}
    </aside></div>`,
  })

  App.route('leads/:id', {
    title: (p) => D.leads.find((l) => l.id === p.id)?.co ?? 'Lead', cap: 'pricing', nav: 'leads',
    render: (q, p) => {
      const l = D.leads.find((x) => x.id === p.id)
      if (!l) return `${head({ title: 'That lead is not here', sub: 'It may have been removed, or the link may be out of date.' })}${btn('Back to leads', { href: '#/leads', icon: 'left' })}`
      const state = l.st === 'Won' ? alert('success', 'Won', `${l.co} is the client KVA.`, btn('Open client', { v: 'outline', size: 'sm', href: '#/clients/MGR' }))
        : l.st === 'Lost' ? alert('danger', 'Lost', esc(l.reason || 'No reason recorded.'), '', 'x')
          : l.flag ? alert('warning', 'Flagged for follow-up', 'Someone marked this one to come back to.', btn('Clear flag', { v: 'outline', size: 'sm', on: "App.toast('Flag cleared')" }))
            : l.days >= 14 ? alert('warning', 'This lead has gone quiet', `No contact for ${l.days} days. Nothing was scheduled — it turned amber on its own. Adding a note below clears it.`) : ''
      return `${head({ title: l.co, parent: ['Leads', '#/leads'], sub: `${esc(l.loc || 'No location')} · ${l.contacts} contacts · owned by Harry Whitfield`, actions: [chip(l.st, stTone[l.st]), ...(['Won', 'Lost'].includes(l.st) ? [] : [btn(l.flag ? 'Flagged' : 'Flag for follow-up', { v: 'outline', icon: 'flag' }), btn('Lost', { v: 'destructive', on: 'App.lostLead()' }), btn('Won', { icon: 'award', on: 'App.winLead()' })])] })}
      ${state ? `<div class="alert-stack">${state}</div>` : ''}
      <div class="g-aside"><div>
        ${card({ t: 'Activity', act: `<span class="small">${l.notes} · last ${idle(l.days)}</span>`, body: `<div class="stack-sm"><div class="row-wrap"><div class="tf-segmented">${['Note', 'Call', 'Email', 'Meeting'].map((k, i) => `<button class="tf-tab" aria-selected="${i === 0}">${k}</button>`).join('')}</div></div>${textarea('What happened — what they said, what you quoted, what you agreed')}<div class="between"><span class="small">Adding a note resets the quiet clock</span>${btn('Add note', { size: 'sm', on: "App.toast('Note added — the quiet clock resets')" })}</div></div><div class="timeline mt">${D.leadNotes.map((n) => `<div class="ev"><span class="t">${n.at.replace(' ET', '')}</span><span class="rail"></span><div class="body"><b>${n.kind} · Harry Whitfield</b>${esc(n.t)}</div></div>`).join('')}</div>` })}
      </div><aside class="stack">
        ${card({ t: 'Contacts', act: btn('Add', { v: 'outline', size: 'sm', icon: 'plus' }), body: `<div class="list-rows"><div class="lr" style="align-items:flex-start"><span class="tf-avatar tf-avatar--sm brand">${UI.initials(l.contact || 'Orders Desk')}</span><div class="grow"><b>${esc(l.contact || 'Orders desk')} ${chip('Main', 'info', false)}</b><span>Places the orders</span><a class="tf-link small" style="display:block" href="mailto:${l.email}">${l.email}</a></div></div><div class="lr" style="align-items:flex-start"><span class="tf-avatar tf-avatar--sm brand">MR</span><div class="grow"><b>Mark Reyes</b><span>Signs vendor agreements</span></div></div></div><p class="small mt-sm">A firm usually has an orders desk, a manager and someone who signs. Keep them separate.</p>` })}
        ${card({ t: 'Lead', act: btn('Edit details', { v: 'ghost', size: 'sm' }), body: `<dl class="tf-kv"><dt>Status</dt><dd>${l.st}</dd><dt>Owner</dt><dd>Harry Whitfield</dd><dt>Location</dt><dd>${esc(l.loc || '—')}</dd><dt>Deal value</dt><dd class="mono">${l.deal ? money0(l.deal) : 'not recorded'}</dd><dt>First contact</dt><dd class="mono">04/10/2026</dd><dt>Last contact</dt><dd class="mono">${l.last}</dd><dt>Follow up on</dt><dd>—</dd></dl>` })}
      </aside></div>`
    },
  })
  window.App.winLead = () => App.dialog({ title: 'Win Vanderbilt American Title', desc: 'Winning creates the client and links it to this lead. A won lead is closed.', body: `<div class="tf-form-grid">${field('Client code', input('', 'VAT', 'text', 'mono'), '2–8 capitals or digits')}${field('Client name', input('', 'Vanderbilt American Title'))}${field('Time zone', select('Time zone', ['Central', 'Eastern', 'Mountain', 'Arizona', 'Pacific', 'Alaska', 'Hawaii']))}</div>`, foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Win and create the client', { on: "App.act('Vanderbilt American Title is now the client VAT')" })}` })
  window.App.lostLead = () => App.dialog({ title: 'Mark Vanderbilt American Title lost', body: field('Why was it lost?', textarea('A reason is required, so the next person knows why.')), foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Mark lost', { v: 'destructive-solid', on: "App.act('Marked lost','info')" })}` })

  App.route('billing', {
    title: 'Invoicing', cap: 'pricing',
    render: (q) => {
      const tab = q.tab || 'invoices'
      const iss = D.invoices.filter((i) => i.st !== 'Draft')
      const tot = iss.reduce((a, i) => a + i.amt, 0), paid = iss.reduce((a, i) => a + i.paid, 0), owed = iss.reduce((a, i) => a + out(i), 0)
      const overdue = iss.filter((i) => i.st === 'Overdue')
      const pill = q.pill || 'all'
      const rows = pill === 'all' ? D.invoices : D.invoices.filter((i) => i.st === pill)
      const T = {
        invoices: () => `<div class="toolbar">${searchBox('Search invoice or client')}${seg([{ id: 'all', l: 'All', n: D.invoices.length }, ...['Draft', 'Open', 'Part paid', 'Overdue', 'Paid', 'Credited'].map((s) => ({ id: s, l: s, n: D.invoices.filter((i) => i.st === s).length, urgent: s === 'Overdue' }))], pill, 'billing', q, 'pill')}${select('Client', ['All clients', ...D.clients.map((c) => c.code)])}</div>
          ${table({ cols: [
            { l: 'Invoice', r: (i) => `<div class="mono semi">${i.id}</div><span class="tf-cell-sub">issued ${i.issued}</span>` },
            { l: 'Client', r: (i) => `<a class="tf-link semi" href="#/clients/${i.cl}" onclick="event.stopPropagation()">${client(i.cl).n}</a><span class="tf-cell-sub">${i.cl}</span>` },
            { l: 'Month', r: (i) => i.month }, { l: 'Orders', num: true, r: (i) => i.orders },
            { l: 'Amount', num: true, r: (i) => money(i.amt) }, { l: 'Paid', num: true, r: (i) => money(i.paid) }, { l: 'Outstanding', num: true, r: (i) => `<span class="${out(i) > 0 && i.st === 'Overdue' ? 't-bad semi' : ''}">${money(out(i))}</span>` },
            { l: 'Due', r: (i) => `<span class="mono">${i.due}</span>` },
            { l: 'Status', r: (i) => `<div class="row-wrap">${chip(i.st, invTone[i.st])}${!i.sent && i.st !== 'Draft' ? chip('Not sent', 'warning', false) : ''}</div>` },
            { l: '', r: (i) => (i.st === 'Draft' ? btn('Issue', { size: 'sm', on: `event.stopPropagation();App.invoice('${i.id}')` }) : !i.sent ? btn('Send', { size: 'sm', v: 'outline', on: `event.stopPropagation();App.toast('Opened an email to ${client(i.cl).n}','info')` }) : out(i) > 0 ? btn('Record payment', { size: 'sm', v: 'outline', on: `event.stopPropagation();App.payment('${i.id}')` }) : '') },
          ], rows, href: (i) => `javascript:App.invoice('${i.id}')`, min: 1200, foot: ['Total', '', '', String(rows.reduce((a, i) => a + i.orders, 0)), money(rows.reduce((a, i) => a + i.amt, 0)), money(rows.reduce((a, i) => a + i.paid, 0)), money(rows.reduce((a, i) => a + out(i), 0)), '', '', ''], empty: 'No invoices match. Clear the filters, or start a draft from the Unbilled tab.' })}
          <p class="small mt-sm">A draft takes its lines from delivered orders at the fee they were priced at. Issuing fixes the number, the date and the client’s details; after that only payments and credit notes change it.</p>`,
        unbilled: () => `<div class="stack">${[['MGR', 'one invoice a month', [['2026-07', 323, 7429]]], ['CSS', 'one invoice a month', [['2026-08', 22, 638]]], ['MJ', 'one invoice a month', [['2026-07', 2, 46]]]].map(([code, how, months]) => card({ t: `${client(code).n} · ${code}`, d: how, body: `<div class="list-rows">${months.map(([m, n, v]) => `<div class="lr"><div class="grow"><b class="mono">${m}</b><span>${n} delivered orders · ${money(v)}</span></div>${btn(`Draft ${m}`, { size: 'sm', on: `App.toast('Draft ${code} · ${m} created — open it from the register to issue it')` })}</div>`).join('')}</div>` })).join('')}</div>`,
        matrix: () => { const months = D.matrixMonths; return `${card({ t: 'By client and month', d: 'Click any figure to filter the register to it', pad: false, body: table({ label: 'Invoiced by client and month', cols: [{ l: 'Client', r: (r) => `<span class="semi">${client(r[0]).n}</span>` }, ...months.map((m, i) => ({ l: `${m} 2026`, num: true, r: (r) => money(r[1][i]) })), { l: 'Total', num: true, r: (r) => `<b>${money(r[1].reduce((a, b) => a + b, 0))}</b>` }], rows: Object.entries(D.matrix), href: (r) => `#/billing?pill=all&client=${r[0]}`, foot: ['Everyone', ...months.map((m, i) => money(Object.values(D.matrix).reduce((a, r) => a + r[i], 0))), money(Object.values(D.matrix).flat().reduce((a, b) => a + b, 0))] }) })}` },
      }
      return `${head({ title: 'Invoicing', sub: 'Raised from delivered orders. Every figure is exact to the cent.', actions: [can('export') ? btn('Export CSV', { v: 'outline', icon: 'download' }) : '', btn('New draft', { icon: 'plus', on: 'App.newDraft()' })] })}
      ${kpis({ l: 'Invoiced', v: money0(tot), hint: `${iss.length} issued invoices`, icon: 'receipt' }, { l: 'Paid', v: money0(paid), hint: `${Math.round((paid / tot) * 100)}% collected`, icon: 'checkc', tone: 'ok' }, { l: 'Outstanding', v: money0(owed), hint: 'still to collect, after credit notes', icon: 'clock', tone: 'warn' }, { l: 'Overdue', v: money0(overdue.reduce((a, i) => a + out(i), 0)), hint: `${overdue.length} invoices past terms`, icon: 'alert', tone: 'bad', href: '#/billing?pill=Overdue' })}
      <div class="mt">${tabs([{ id: 'invoices', l: 'Invoices' }, { id: 'unbilled', l: 'Unbilled', n: 3 }, { id: 'matrix', l: 'Client × month' }], tab, 'billing')}</div>${T[tab]()}`
    },
  })
  window.App.invoice = (id) => {
    const i = D.invoices.find((x) => x.id === id)
    const acts = i.st === 'Draft' ? `${btn('Close', { v: 'outline', on: 'App.close()' })}${btn('Void draft', { v: 'destructive' })}${btn('Issue', { on: "App.act('INV-2026-0431 issued for $638.00')" })}` : out(i) > 0 ? `${btn('Close', { v: 'outline', on: 'App.close()' })}${btn('Credit note', { v: 'secondary' })}${btn('Record payment', { on: `App.payment('${i.id}')` })}` : `<span class="grow small">Nothing more can be done to this invoice.</span>${btn('Close', { on: 'App.close()' })}`
    App.dialog({ title: i.id, wide: true, desc: `${client(i.cl).n} · ${i.month}`, body: `<div class="stack"><div class="kv-grid">${[['Status', chip(i.st, invTone[i.st])], ['Issued', i.issued], ['Due', i.due], ['Total', money(i.amt)], ['Paid', money(i.paid)], ['Outstanding', `<b>${money(out(i))}</b>`]].map(([k, v]) => `<div><dt>${k}</dt><dd class="mono">${v}</dd></div>`).join('')}</div>${table({ cols: [{ l: 'Description', r: (r) => r[0] }, { l: 'Qty', num: true, r: (r) => r[1] }, { l: 'Unit', num: true, r: (r) => money(r[2]) }, { l: 'Amount', num: true, r: (r) => money(r[1] * r[2]) }], rows: [['LIEN — Lien Search', Math.round(i.orders * 0.4), 23], ['PRLP — Legal & Vesting', Math.round(i.orders * 0.35), 29], ['COS — Current Owner Search', Math.round(i.orders * 0.25), 21]] })}${i.paid ? `<div class="kv-label">Payments</div><p class="small mono">07/15/2026 · ${money(i.paid)} · ACH · REF 88213</p>` : ''}</div>`, foot: acts })
  }
  window.App.payment = (id) => { const i = D.invoices.find((x) => x.id === id); App.dialog({ title: `Record a payment on ${i.id}`, desc: `${client(i.cl).n} · ${i.month} · ${money(out(i))} owed of ${money(i.amt)}.`, body: `<div class="tf-form-grid">${field('Amount received (USD)', input('', out(i).toFixed(2), 'text', 'mono'))}${field('Method', select('Method', ['ACH', 'Wire', 'Check', 'Card', 'Other']))}${field('Received on', input('MM/DD/YYYY', '08/03/2026', 'text', 'mono'))}${field('Reference', input('Check number, wire reference'))}</div>`, foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Record payment', { on: "App.act('Payment recorded')" })}` }) }
  window.App.newDraft = () => App.dialog({ title: 'New draft invoice', desc: 'The draft takes every delivered, unbilled order of that month at the fee it was priced at. Nothing is final until you issue it.', body: `<div class="tf-form-grid">${field('Client', select('Client', D.clients.filter((c) => c.active).map((c) => [c.code, c.n])))}${field('Month', input('2026-07', '2026-07', 'text', 'mono'), 'Leave empty for a client invoiced for every order.')}</div>`, foot: `${btn('Cancel', { v: 'outline', on: 'App.close()' })}${btn('Create draft', { on: "App.act('Draft MGR · 2026-07 created — open it from the register to issue it')" })}` })

  App.route('clients/:code', {
    title: (p) => client(p.code)?.n ?? 'Client', cap: 'pricing', nav: 'billing',
    render: (q, p) => {
      const c = client(p.code)
      if (!c) return `${head({ title: 'That client is not here', sub: 'It may have been removed, or the link may be out of date.' })}${btn('Back to invoicing', { href: '#/billing', icon: 'left' })}`
      const tab = q.tab || 'overview'
      const owed = c.inv - c.paid
      const T = {
        overview: () => `${kpis({ l: 'Orders', v: c.orders.toLocaleString('en-US'), hint: `${c.billed.toLocaleString('en-US')} billed`, icon: 'list' }, { l: 'Invoiced', v: money0(c.inv), hint: 'all time', icon: 'receipt', href: `#/clients/${c.code}?tab=invoices` }, { l: 'Paid', v: money0(c.paid), hint: `${Math.round((c.paid / c.inv) * 100)}% collected`, icon: 'checkc', tone: 'ok' }, { l: 'Outstanding', v: money0(owed), hint: owed > 0 ? 'still to collect' : 'all settled', icon: 'clock', tone: owed > 0 ? 'warn' : undefined })}
          ${c.orders > c.billed ? `<div class="mt">${alert('warning', `${(c.orders - c.billed).toLocaleString('en-US')} orders with no invoice`, `${c.orders.toLocaleString('en-US')} orders, of which ${c.billed.toLocaleString('en-US')} are billed. Either work that never completed, or billing that never happened — worth reconciling before it becomes a year of drift.`, btn('Investigate', { v: 'outline', size: 'sm', href: '#/billing?tab=unbilled' }))}</div>` : ''}
          <div class="g2 mt">${card({ t: 'Details', act: btn('Edit client', { v: 'ghost', size: 'sm', icon: 'edit' }), body: `<dl class="tf-kv"><dt>Name</dt><dd>${c.n}</dd><dt>Code on orders</dt><dd class="mono">${c.code}</dd><dt>Email</dt><dd>${c.email ?? 'not recorded'}</dd><dt>Phone</dt><dd class="mono">${c.phone ?? 'not recorded'}</dd><dt>Payment terms</dt><dd>${c.terms}</dd><dt>Time zone</dt><dd>${c.tz}</dd><dt>Status</dt><dd>${c.active ? chip('Active', 'success') : chip('Inactive — no new orders', 'neutral')}</dd></dl>` })}
          ${card({ t: 'Invoiced by month', body: bars(D.matrixMonths.map((m, i) => ({ l: `${m} 2026`, v: ((D.matrix[c.code]?.[i] ?? 0) / Math.max(...(D.matrix[c.code] ?? [1]))) * 100, fig: money0(D.matrix[c.code]?.[i] ?? 0) }))) })}</div>`,
        turnaround: () => card({ t: `What you’ve promised ${c.n}`, act: btn('Add product', { size: 'sm', icon: 'plus' }), pad: false, body: table({ cols: [{ l: 'Product', r: (r) => `<span class="semi">${r[1]}</span>` }, { l: 'Turnaround', r: (r) => `<span class="mono">${r[2]}h</span>` }, { l: 'Clock', r: () => '24/7 incl. weekends' }, { l: '', r: () => btn('Edit', { v: 'ghost', size: 'sm' }) }], rows: D.promiseRules.filter((r) => r[0] === c.code), empty: `No turnaround set — orders for ${c.n} fall back to the 24h default. Set one for each product you have promised them.` }) }),
        invoices: () => table({ cols: [{ l: 'Invoice', r: (i) => `<span class="mono semi">${i.id}</span>` }, { l: 'Month', r: (i) => i.month }, { l: 'Orders', num: true, r: (i) => i.orders }, { l: 'Amount', num: true, r: (i) => money(i.amt) }, { l: 'Received', num: true, r: (i) => money(i.paid) }, { l: 'Outstanding', num: true, r: (i) => money(out(i)) }, { l: 'Status', r: (i) => chip(i.st, invTone[i.st]) }], rows: D.invoices.filter((i) => i.cl === c.code), href: (i) => `javascript:App.invoice('${i.id}')`, empty: `Nothing has been invoiced to ${c.n} yet.` }),
        prefixes: () => card({ t: `Order number prefixes that belong to ${c.n}`, act: btn('Add', { size: 'sm', icon: 'plus' }), body: `<div class="list-rows">${['MI', 'PA', 'FL', 'WV'].map((s) => `<div class="lr"><span class="lr-ic">${icon('right')}</span><div class="grow"><b class="mono">${c.code}${s}-…</b><span>Incoming mail carrying this prefix resolves to ${c.n}</span></div>${btn('Remove', { v: 'ghost', size: 'sm' })}</div>`).join('')}</div>` }),
        rates: () => card({ t: `Rate cards that price ${c.n}`, act: btn('Add rate', { size: 'sm', icon: 'plus' }), pad: false, body: table({ cols: [{ l: 'Product', r: (pr) => `<span class="semi">${pr.code}</span>` }, { l: 'Applies to', r: (pr, i) => (i % 3 ? c.n : 'Every client') }, { l: 'From', r: () => '<span class="mono">01/01/2026</span>' }, { l: 'Price', num: true, r: (pr) => money(pr.fee) }, { l: 'Priority', num: true, r: () => '+$4.00' }, { l: 'Rush', num: true, r: () => '+$9.00' }, { l: '', r: () => btn('Change', { v: 'ghost', size: 'sm' }) }], rows: D.products.slice(0, 6), footNote: 'The newest card whose day has come wins, and a card for this client beats one for every client.' }) }),
      }
      return `${head({ title: c.n, parent: ['Invoicing', '#/billing'], sub: `Client code <span class="mono">${c.code}</span> · ${c.orders.toLocaleString('en-US')} orders · ${c.terms}`, actions: [c.active ? '' : chip('Inactive', 'neutral'), btn('Edit client', { v: 'outline', icon: 'edit' })] })}
      ${tabs([{ id: 'overview', l: 'Overview' }, { id: 'turnaround', l: 'Turnaround' }, { id: 'invoices', l: 'Invoices' }, { id: 'prefixes', l: 'Order prefixes' }, { id: 'rates', l: 'Rates' }], tab, `clients/${c.code}`)}${T[tab]()}`
    },
  })
  const bars = UI.bars
})()
