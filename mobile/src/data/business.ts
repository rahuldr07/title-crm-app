import { SEEDS, staffOf } from './roster'
import type { AppNotification, Ageing, Candidate, CandidateStage, Client, County, Glance, Grouping, Invoice, InvoiceList, InvoiceStatus, LedgerRow, LinkHealth, Opening, PayrollRun, PettyBox, Range, Report, ReportKind } from './types'

const daysFromNow = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString()
const dateFromNow = (d: number) => daysFromNow(d).slice(0, 10)
const money = (n: number) => n.toFixed(2)

const COUNTY_SEED: [string, string, string, number | null, [string, LinkHealth][], string?][] = [
  ['GA', 'Chatham', '13051', 1985, [['recorder', 'ok'], ['tax', 'ok'], ['court', 'slow']]],
  ['GA', 'Fulton', '13121', 1978, [['recorder', 'ok'], ['tax', 'login_required']], 'Needs a paid login for images before 1990.'],
  ['FL', 'Hillsborough', '12057', 1965, [['recorder', 'ok'], ['tax', 'ok'], ['court', 'ok']]],
  ['FL', 'Miami-Dade', '12086', 1970, [['recorder', 'moved'], ['tax', 'ok']], 'Recorder site moved to a new address in November.'],
  ['TX', 'Collin', '48085', 1980, [['recorder', 'ok'], ['tax', 'ok']]],
  ['TX', 'Harris', '48201', 1960, [['recorder', 'broken'], ['tax', 'ok'], ['court', 'ok']], 'Recorder search is down; call the clerk for copies.'],
  ['OH', 'Franklin', '39049', 1982, [['recorder', 'ok'], ['tax', 'ok']]],
  ['NC', 'Buncombe', '37021', 1990, [['recorder', 'ok'], ['tax', 'slow']]],
  ['IL', 'Cook', '17031', 1985, [['recorder', 'ok'], ['tax', 'ok'], ['court', 'login_required']]],
  ['AZ', 'Maricopa', '04013', 1974, [['recorder', 'ok'], ['tax', 'ok']]],
  ['TN', 'Davidson', '47037', 1988, [['recorder', 'ok'], ['tax', 'unchecked']]],
]

export const counties: County[] = COUNTY_SEED.map(([state, name, fips, year, links, notes], i) => ({
  id: `cty-${i}`,
  state,
  name,
  fips,
  index_start_year: year,
  notes: notes ?? null,
  links: links.map(([kind, health], j) => ({
    id: `lnk-${i}-${j}`,
    county_id: `cty-${i}`,
    kind,
    url: `https://www.${name.toLowerCase().replace(/[^a-z]/g, '')}county${state.toLowerCase()}.gov/${kind}`,
    last_status: health,
    status_since_at: daysFromNow(-(i + j + 1)),
    last_checked_at: health === 'unchecked' ? null : daysFromNow(-0.1),
    last_ms: health === 'unchecked' ? null : health === 'slow' ? 6400 : 420 + i * 37,
    last_error: health === 'broken' ? 'The site did not answer.' : null,
  })),
}))

export const clients: Client[] = [
  ['DLX', 'Dixon & Lasseter', 30, 'billing@dixonlasseter.example', '+1 912 555 0140', '84000.00'],
  ['FKT', 'Firstkey Title', 15, 'ap@firstkeytitle.example', '+1 813 555 0118', '126000.00'],
  ['NST', 'Northstar Abstract', 30, 'accounts@northstar.example', '+1 614 555 0193', '52000.00'],
  ['CLR', 'Clearpath Title', 45, 'finance@clearpath.example', '+1 972 555 0176', '38000.00'],
  ['HRB', 'Harbor Land Services', 30, null, '+1 615 555 0102', null],
].map(([code, name, terms, email, phone, deal], i) => ({
  id: `cl-${code}`,
  code: String(code),
  name: String(name),
  active: i < 4,
  invoices_every_order: i === 1,
  payment_terms_days: Number(terms),
  priority_divisor: 2,
  rush_divisor: 4,
  rush_minimum_hours: 6,
  timezone: 'America/New_York',
  billing_email: email as string | null,
  phone: phone as string | null,
  deal_value: deal as string | null,
  intake_automatic: false,
}))

type InvSeed = [string, number, InvoiceStatus, number, number]

const INV_SEED: InvSeed[] = [
  ['DLX', 4, 'issued', 6420, 0],
  ['FKT', 2, 'paid', 11880, 11880],
  ['FKT', 9, 'partly_paid', 9240, 5000],
  ['NST', 40, 'overdue', 4310, 0],
  ['CLR', 70, 'overdue', 2860, 900],
  ['DLX', 35, 'paid', 7150, 7150],
  ['NST', 12, 'issued', 3980, 0],
  ['CLR', 1, 'draft', 2140, 0],
  ['FKT', 32, 'paid', 12460, 12460],
  ['DLX', 64, 'credited', 1200, 0],
  ['NST', 95, 'overdue', 1860, 0],
]

export const invoices: Invoice[] = INV_SEED.map(([code, ago, status, total, paid], i) => {
  const cl = clients.find((c) => c.code === code)!
  const credited = status === 'credited' ? total : 0
  const issued = status === 'draft' ? null : dateFromNow(-ago)
  return {
    id: `inv-${i}`,
    number: status === 'draft' ? null : `BI-26-${String(318 - i).padStart(4, '0')}`,
    client_id: cl.id,
    client_code: cl.code,
    client_name: cl.name,
    period_month: null,
    month: dateFromNow(-ago).slice(0, 7),
    issued_on: issued,
    due_on: issued ? dateFromNow(-ago + cl.payment_terms_days) : null,
    status,
    partly_paid: status === 'partly_paid' || (status === 'overdue' && paid > 0),
    line_count: Math.round(total / 55),
    subtotal: money(total),
    total: money(total),
    paid: money(paid),
    credited: money(credited),
    outstanding: money(Math.max(0, total - paid - credited)),
    voided_at: null,
    sent_at: issued ? daysFromNow(-ago + 0.2) : null,
    sent_to: issued ? cl.billing_email : null,
    created_at: daysFromNow(-ago - 1),
  }
})

const sum = (list: Invoice[], f: (i: Invoice) => string) => list.reduce((n, i) => n + Number(f(i)), 0)

export function invoiceList(status?: InvoiceStatus, clientId?: string): InvoiceList {
  const base = invoices.filter((i) => !clientId || i.client_id === clientId)
  const rows = base.filter((i) => !status || i.status === status)
  const count = (s: InvoiceStatus) => base.filter((i) => i.status === s).length
  return {
    rows,
    total: rows.length,
    totals: { billed: money(sum(rows, (i) => i.total)), paid: money(sum(rows, (i) => i.paid)), due: money(sum(rows, (i) => i.outstanding)) },
    counts: { all: base.length, draft: count('draft'), issued: count('issued'), partly_paid: count('partly_paid'), paid: count('paid'), credited: count('credited'), overdue: count('overdue'), void: count('void') },
  }
}

export function glanceFor(clientId?: string): Glance {
  const list = invoices.filter((i) => (!clientId || i.client_id === clientId) && i.status !== 'draft')
  const overdue = list.filter((i) => i.status === 'overdue')
  const unbilled = clientId ? (clientId === 'cl-CLR' ? 9 : 14) : 37
  return {
    invoices: list.length,
    orders: list.reduce((n, i) => n + i.line_count, 0),
    billed: money(sum(list, (i) => i.total)),
    paid: money(sum(list, (i) => i.paid)),
    credited: money(sum(list, (i) => i.credited)),
    owed: money(sum(list, (i) => i.outstanding)),
    overdue: money(sum(overdue, (i) => i.outstanding)),
    overdue_invoices: overdue.length,
    unbilled_orders: unbilled,
    unbilled_amount: money(unbilled * 55),
    clients_to_bill: clientId ? 1 : 3,
    lifetime_orders: clientId ? 1240 : 5310,
  }
}

export function ageing(): Ageing {
  const empty = () => ({ not_yet_due: 0, days_1_30: 0, days_31_60: 0, days_61_90: 0, over_90: 0, total: 0, invoices: 0 })
  const by = new Map<string, ReturnType<typeof empty>>()
  const totals = empty()
  const today = dateFromNow(0)
  for (const i of invoices) {
    const owed = Number(i.outstanding)
    if (!owed || !i.due_on) continue
    const late = Math.floor((Date.parse(today) - Date.parse(i.due_on)) / 86_400_000)
    const bucket = late <= 0 ? 'not_yet_due' : late <= 30 ? 'days_1_30' : late <= 60 ? 'days_31_60' : late <= 90 ? 'days_61_90' : 'over_90'
    const row = by.get(i.client_id) ?? empty()
    for (const r of [row, totals]) {
      r[bucket] += owed
      r.total += owed
      r.invoices += 1
    }
    by.set(i.client_id, row)
  }
  const fmt = (r: ReturnType<typeof empty>) => ({ not_yet_due: money(r.not_yet_due), days_1_30: money(r.days_1_30), days_31_60: money(r.days_31_60), days_61_90: money(r.days_61_90), over_90: money(r.over_90), total: money(r.total), invoices: r.invoices })
  return {
    rows: [...by.entries()].map(([id, r]) => {
      const cl = clients.find((c) => c.id === id)!
      return { ...fmt(r), client_id: id, client_code: cl.code, client_name: cl.name }
    }),
    totals: fmt(totals),
  }
}

export const payrollRuns: PayrollRun[] = [
  ['2026-12-01', 'draft', 0, 0],
  ['2026-11-01', 'published', 12, 12],
  ['2026-10-01', 'published', 12, 12],
  ['2026-09-01', 'published', 11, 11],
  ['2026-08-01', 'published', 11, 11],
].map(([month, status, slips, docs], i) => ({
  id: `run-${i}`,
  month: String(month),
  status: String(status),
  approved_at: status === 'published' ? `${String(month).slice(0, 7)}-28T10:00:00Z` : null,
  approved_by_id: status === 'published' ? 'acc-rahul' : null,
  published_at: status === 'published' ? `${String(month).slice(0, 7)}-28T12:30:00Z` : null,
  payslip_count: Number(slips),
  documents_ready: Number(docs),
  created_at: `${String(month).slice(0, 7)}-25T09:00:00Z`,
}))

export const PAYROLL_TOTALS: Record<string, { gross: number; net: number }> = {
  '2026-11-01': { gross: 498600, net: 452300 },
  '2026-10-01': { gross: 492400, net: 447100 },
  '2026-09-01': { gross: 461800, net: 419900 },
  '2026-08-01': { gross: 458200, net: 416700 },
}

export const openings: Opening[] = [
  ['Title searcher', 'd1', 3, 1, 'full_time', 'Two searchers leaving and more Florida work'],
  ['QC reviewer', 'd3', 1, 0, 'full_time', 'Typing QC is short on Mondays'],
  ['Typing intern', 'd2', 2, 2, 'intern', 'Summer intake'],
].map(([title, dept, seats, filled, kind, reason], i) => ({
  id: `op-${i}`,
  title: String(title),
  department_id: String(dept),
  seats: Number(seats),
  filled: Number(filled),
  employment_type: kind as Opening['employment_type'],
  reason: String(reason),
  status: Number(filled) >= Number(seats) ? 'closed' : 'open',
  opened_at: daysFromNow(-30 + i * 6),
  closed_at: Number(filled) >= Number(seats) ? daysFromNow(-4) : null,
}))

export const STAGE_ORDER: CandidateStage[] = ['applied', 'screened', 'interview', 'offer', 'verification', 'joined']

export const candidates: Candidate[] = (
  [
    ['Neha Kulkarni', 0, 2, 'interview', 'Referral', 'Did title work at a US outsourcer for two years.'],
    ['Imran Qureshi', 0, 1, 'applied', 'Naukri', ''],
    ['Sowmya Rao', 0, 3, 'offer', 'LinkedIn', 'Asked for a joining date in January.'],
    ['Deepak Joshi', 0, 0.5, 'screened', 'Walk-in', 'Fresher, good typing speed.'],
    ['Ritu Agarwal', 1, 4, 'interview', 'Referral', 'Strong on Florida counties.'],
    ['Tarun Bhat', 1, 2, 'rejected', 'Naukri', ''],
    ['Kavya Pillai', 0, 1, 'verification', 'Referral', ''],
    ['Manoj Varma', 2, 0, 'joined', 'Campus', ''],
  ] as [string, number, number, CandidateStage, string, string][]
).map(([name, op, exp, stage, src, note], i) => ({
  id: `cand-${i}`,
  opening_id: `op-${op}`,
  opening_title: openings[op]!.title,
  full_name: name,
  experience_years: exp,
  source: src,
  note,
  stage,
  stage_since: daysFromNow(-(i % 4) - 1),
  rejected_reason: stage === 'rejected' ? 'Could not do the night shift.' : null,
  left_stage: stage === 'rejected' ? 'interview' : null,
  withdrawn_at: null,
  withdrawn_by_id: null,
  staff_member_id: null,
  applied_at: daysFromNow(-14 - i),
  joined_at: stage === 'joined' ? daysFromNow(-3) : null,
}))

export function moveCandidate(id: string, to: 'next' | 'reject', reason?: string) {
  const c = candidates.find((x) => x.id === id)
  if (!c) throw new Error('That candidate is no longer on file.')
  if (to === 'reject') {
    c.left_stage = c.stage
    c.stage = 'rejected'
    c.rejected_reason = reason ?? null
  } else {
    const at = STAGE_ORDER.indexOf(c.stage)
    if (at < 0 || at >= STAGE_ORDER.length - 1) return
    c.stage = STAGE_ORDER[at + 1]!
    if (c.stage === 'joined') c.joined_at = new Date().toISOString()
  }
  c.stage_since = new Date().toISOString()
}

const lakshmi = SEEDS.find((s) => s.key === 'lakshmi')!
const arjun = SEEDS.find((s) => s.key === 'arjun')!

export const pettyBoxes: PettyBox[] = [
  { id: 'box-main', name: 'Front office', custodian_staff_id: staffOf(lakshmi.key), custodian_name: lakshmi.name, float_amount: '10000.00', entry_limit: '2000.00', count_every_days: 7, balance: '3640.00', last_counted_on: dateFromNow(-9), last_counted_by_name: lakshmi.name, count_due: true, unvouched: 2, retired: false },
  { id: 'box-floor', name: 'Production floor', custodian_staff_id: staffOf(arjun.key), custodian_name: arjun.name, float_amount: '5000.00', entry_limit: '1000.00', count_every_days: 14, balance: '4210.00', last_counted_on: dateFromNow(-3), last_counted_by_name: arjun.name, count_due: false, unvouched: 0, retired: false },
]

const LEDGER_SEED: Record<string, [number, 'credit' | 'debit', string, string | null, number, boolean][]> = {
  'box-main': [
    [0, 'debit', 'Tea and snacks for the night shift', 'Sri Krishna Bakery', 640, true],
    [1, 'debit', 'Courier to the bank', 'Blue Dart', 220, false],
    [2, 'debit', 'Printer toner', 'Office Mart', 1850, true],
    [4, 'debit', 'Auto fare for a late shift', null, 340, false],
    [5, 'debit', 'Drinking water cans', 'Aqua Fresh', 450, true],
    [7, 'credit', 'Top-up from the bank', null, 6000, true],
    [9, 'debit', 'Diwali sweets', 'Anand Sweets', 2900, true],
  ],
  'box-floor': [
    [1, 'debit', 'Headset replacement', 'Croma', 790, true],
    [6, 'credit', 'Top-up from the front office', null, 2000, true],
  ],
}

const ADDED: Record<string, number> = {}

export function ledgerFor(boxId: string): LedgerRow[] {
  const box = pettyBoxes.find((b) => b.id === boxId)
  if (!box) throw new Error('That cash box is no longer open.')
  let after = Number(box.balance)
  const top = 120 + (ADDED[boxId] ?? 0)
  return (LEDGER_SEED[boxId] ?? []).map(([ago, kind, what, party, amount, receipt], i) => {
    const before = kind === 'debit' ? after + amount : after - amount
    const row: LedgerRow = { id: `${boxId}-v${top - i}`, voucher: top - i, kind, what, party, amount: money(amount), occurred_on: dateFromNow(-ago), receipt, balance_before: money(before), balance_after: money(after), recorded_by_id: null }
    after = before
    return row
  })
}

export function recordEntry(boxId: string, input: { kind: 'credit' | 'debit'; what: string; party?: string | null; amount: string; occurred_on?: string | null; receipt?: boolean }): LedgerRow {
  const box = pettyBoxes.find((b) => b.id === boxId)
  if (!box || box.retired) throw new Error('That cash box is no longer open.')
  const amount = Number(input.amount)
  if (!(amount > 0)) throw new Error('Enter an amount above zero.')
  if (input.kind === 'debit' && amount > Number(box.entry_limit)) throw new Error(`Each payment from this box can be up to ₹${Number(box.entry_limit).toLocaleString('en-IN')}.`)
  const balance = Number(box.balance)
  if (input.kind === 'debit' && amount > balance) throw new Error('There is not that much cash left in the box.')
  const ago = input.occurred_on ? Math.max(0, Math.round((Date.parse(dateFromNow(0)) - Date.parse(input.occurred_on)) / 86_400_000)) : 0
  LEDGER_SEED[boxId] = [[ago, input.kind, input.what.trim(), input.party?.trim() || null, amount, !!input.receipt], ...(LEDGER_SEED[boxId] ?? [])]
  ADDED[boxId] = (ADDED[boxId] ?? 0) + 1
  box.balance = money(input.kind === 'debit' ? balance - amount : balance + amount)
  if (!input.receipt && input.kind === 'debit') box.unvouched += 1
  return ledgerFor(boxId)[0]!
}

export const REPORTS: { kind: ReportKind; label: string; group: Grouping }[] = [
  { kind: 'received_delivered', label: 'Received and delivered', group: 'day' },
  { kind: 'turnaround', label: 'Turnaround', group: 'client' },
  { kind: 'productivity', label: 'Productivity', group: 'staff' },
  { kind: 'quality', label: 'Quality', group: 'staff' },
  { kind: 'revenue', label: 'Revenue', group: 'client' },
  { kind: 'sla_breaches', label: 'Late orders', group: 'client' },
]

const workers = SEEDS.filter((s) => s.target > 0)

export function reportFor(kind: ReportKind, range: Range): Report {
  const span = Math.max(1, Math.round((Date.parse(range.last) - Date.parse(range.first)) / 86_400_000) + 1)
  const base = { kind, since: range.first, until: range.last, generated_at: new Date().toISOString() }
  const active = clients.filter((c) => c.active)
  switch (kind) {
    case 'received_delivered': {
      const days = Array.from({ length: Math.min(span, 14) }, (_, i) => {
        const d = new Date(Date.parse(range.last) - i * 86_400_000)
        return d.toISOString().slice(0, 10)
      }).reverse()
      const rows = days.map((d, i) => {
        const weekend = [0, 6].includes(new Date(d).getUTCDay())
        const got = weekend ? 4 + (i % 3) : 38 + ((i * 7) % 13)
        return [d, got, weekend ? got + 2 : got - 3 + (i % 5)]
      })
      return { ...base, group: 'day', columns: [{ key: 'day', label: 'Day', kind: 'text' }, { key: 'received', label: 'Received', kind: 'count' }, { key: 'delivered', label: 'Delivered', kind: 'count' }], rows, totals: ['Total', rows.reduce((n, r) => n + Number(r[1]), 0), rows.reduce((n, r) => n + Number(r[2]), 0)] }
    }
    case 'turnaround':
      return { ...base, group: 'client', columns: [{ key: 'client', label: 'Client', kind: 'text' }, { key: 'orders', label: 'Orders', kind: 'count' }, { key: 'hours', label: 'Average', kind: 'hours' }], rows: active.map((c, i) => [c.name, (span * (9 - i * 2)) | 0, 18.4 + i * 3.1]), totals: null }
    case 'productivity':
      return { ...base, group: 'staff', columns: [{ key: 'staff', label: 'Person', kind: 'text' }, { key: 'orders', label: 'Orders', kind: 'count' }, { key: 'hours', label: 'Hours', kind: 'hours' }], rows: workers.map((s, i) => [s.name, Math.round((s.target * span * (0.78 + (i % 4) * 0.06)) / 1.4), Math.round(span * 7.2 * 10) / 10]), totals: null }
    case 'quality':
      return { ...base, group: 'staff', columns: [{ key: 'staff', label: 'Person', kind: 'text' }, { key: 'checked', label: 'Checked', kind: 'count' }, { key: 'score', label: 'Score', kind: 'score' }], rows: workers.filter((s) => s.score > 0).map((s, i) => [s.name, 20 + i * 3, s.score]), totals: null }
    case 'revenue':
      return { ...base, group: 'client', columns: [{ key: 'client', label: 'Client', kind: 'text' }, { key: 'orders', label: 'Orders', kind: 'count' }, { key: 'revenue', label: 'Billed', kind: 'money' }], rows: active.map((c, i) => [c.name, span * (9 - i * 2), money(span * (9 - i * 2) * (52 + i * 4))]), totals: null }
    default:
      return { ...base, group: 'client', columns: [{ key: 'client', label: 'Client', kind: 'text' }, { key: 'late', label: 'Late', kind: 'count' }, { key: 'share', label: 'Share', kind: 'bps' }], rows: active.map((c, i) => [c.name, Math.max(0, Math.round(span / 5) - i), 120 + i * 85]), totals: null }
  }
}

export const notifications: AppNotification[] = [
  { id: 'n1', kind: 'order_breached', title: 'Order DLX-2026-1188 is late', body: 'It was due at 4:00 PM and is still in typing with Divya Nair.', link: null, read_at: null, created_at: daysFromNow(-0.04) },
  { id: 'n2', kind: 'link_check_failed', title: 'Harris County recorder is down', body: 'The nightly check could not reach the recorder search.', link: null, read_at: null, created_at: daysFromNow(-0.3) },
  { id: 'n3', kind: 'security_alert', title: 'New sign-in on a Galaxy S24', body: 'Anil Reddy signed in from a phone we have not seen before.', link: null, read_at: daysFromNow(-0.9), created_at: daysFromNow(-1) },
  { id: 'n4', kind: 'lead_follow_up', title: 'Follow up with Harbor Land Services', body: 'You planned to send them a price list this week.', link: null, read_at: daysFromNow(-1.5), created_at: daysFromNow(-2) },
]

let linked = false
let started = 0

export function linkNotifications(late: { id: string; number: string; holder: string | null }[]) {
  const now = Date.now()
  if (!linked && late[0]) {
    linked = true
    started = now
    const n1 = notifications.find((n) => n.id === 'n1')
    if (n1) Object.assign(n1, { title: `Order ${late[0].number} is late`, body: late[0].holder ? `It is past its due time and still with ${late[0].holder}.` : 'It is past its due time and nobody has it yet.', link: `/orders/${late[0].id}` })
    const n2 = notifications.find((n) => n.id === 'n2')
    if (n2) n2.link = '/linkcheck'
    const n3 = notifications.find((n) => n.id === 'n3')
    if (n3) n3.link = '/security'
  }
  const next = late[1]
  if (next && started && now - started > 90_000 && !notifications.some((n) => n.id === 'n5')) {
    notifications.unshift({ id: 'n5', kind: 'order_breached', title: `Order ${next.number} is late`, body: next.holder ? `It just went past its due time with ${next.holder}.` : 'It just went past its due time and nobody has it yet.', link: `/orders/${next.id}`, read_at: null, created_at: new Date(now).toISOString() })
  }
}

export function readNotifications(id?: string) {
  const at = new Date().toISOString()
  for (const n of notifications) if (!id || n.id === id) n.read_at ??= at
}
