import type { Source } from './source'
import * as biz from './business'
import { searchDemo } from './search'
import { makeChat } from './chat'
import { demoNames, makeIntake } from './intake'
import { draftPaper, orderFiles, orderPaper } from './papers'
import { NeedsConfirm } from './problem'
import { isWaitCode, WAITS } from '@/theme'
import * as roster from './roster'
import type { Activity, DeskState, GiveOut, GiveOutStage, GivenRow, Me, PlacementStep, Note, Order, OrderCost, OrderDetail, OrderList, Payslip, Stage, StageRow, Target, Today } from './types'

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

const STAFF_CAPS = ['own', 'orders.view.own', 'orders.move', 'orders.work', 'leave.request', 'payslips.own', 'attendance.punch', 'chat.use']
const LEAD_CAPS = [
  'own',
  'all',
  'assign',
  'qc',
  'orders.view.all',
  'orders.move',
  'orders.work',
  'orders.create',
  'dashboard.view',
  'assign.view',
  'assign.manage',
  'intake.view',
  'intake.manage',
  'quality.rate',
  'leave.approve',
  'attendance.approve',
  'attendance.view',
  'reports.view',
  'leave.request',
  'payslips.own',
  'attendance.punch',
  'chat.use',
]

const HR_CAPS = [
  'own',
  'people.view',
  'people.manage',
  'people.personal',
  'attendance.view',
  'attendance.approve',
  'attendance.roster',
  'leave.view',
  'leave.approve',
  'leave.manage',
  'pay.view',
  'payroll.view',
  'payroll.prepare',
  'hiring.view',
  'recruitment.view',
  'recruitment.manage',
  'petty_cash.view',
  'petty_cash.record',
  'leave.request',
  'payslips.own',
  'attendance.punch',
  'chat.use',
]

const ADMIN_CAPS = [...LEAD_CAPS, 'people.view', 'people.manage', 'people.personal', 'leave.view', 'quality.view', 'clients.view', 'invoices.view', 'payroll.view', 'recruitment.view', 'recruitment.manage', 'petty_cash.view', 'petty_cash.record', 'roles.view', 'roles.manage', 'audit.view', 'company.edit', 'settings.edit', 'reports.export']

const DEMO_USERS: Record<string, { key: string; caps: string[]; role: string }> = {
  'staff@demo': { key: 'priya', caps: STAFF_CAPS, role: 'Processor' },
  'lead@demo': { key: 'arjun', caps: [...LEAD_CAPS, 'people.view', 'leave.view', 'quality.view'], role: 'Team lead' },
  'hr@demo': { key: 'lakshmi', caps: HR_CAPS, role: 'HR' },
  'admin@demo': { key: 'rahul', caps: ADMIN_CAPS, role: 'Admin' },
}

const nameOf = (key: string) => roster.SEEDS.find((s) => s.key === key)?.name ?? key

const meFor = (email: string): Me => {
  const u = DEMO_USERS[email] ?? DEMO_USERS['staff@demo']!
  return {
    account_id: roster.accountOf(u.key),
    tenant_id: 'demo',
    email,
    name: nameOf(u.key),
    company: 'demo',
    company_name: 'Borassus Infotech (demo)',
    session_id: 'demo-session',
    remember: true,
    expires_at: hoursFromNow(24 * 30),
    idle_minutes: 30,
    capabilities: u.caps,
    grants: {},
    withheld: [],
    impersonation: null,
    roles: [{ id: 'r1', name: u.role, primary: true, ends_at: null }],
  }
}

const STAGES: Stage[] = ['search', 'search_qc', 'typing', 'typing_qc', 'rts']
const PEOPLE = ['Priya Raman', 'Kiran Rao', 'Divya Nair', 'Sanjay Kumar', 'Meena Iyer']

const CLIENTS = [
  ['DLX', 'Dixon & Lasseter'],
  ['FKT', 'Firstkey Title'],
  ['NST', 'Northstar Abstract'],
  ['CLR', 'Clearpath Title'],
] as const

const PLACES = [
  ['1408 Magnolia Ave', 'Savannah', 'GA', 'Chatham'],
  ['77 Harbor View Dr', 'Tampa', 'FL', 'Hillsborough'],
  ['3021 Oak Ridge Ln', 'Plano', 'TX', 'Collin'],
  ['516 W Elm St', 'Columbus', 'OH', 'Franklin'],
  ['89 Pinecrest Rd', 'Asheville', 'NC', 'Buncombe'],
  ['2200 Lakeshore Blvd', 'Chicago', 'IL', 'Cook'],
  ['14 Willow Ct', 'Phoenix', 'AZ', 'Maricopa'],
  ['640 Cedar Hill Rd', 'Nashville', 'TN', 'Davidson'],
] as const

type Seed = { status: string; due: number; holder?: string | null; tier?: Order['tier']; waiting?: string; sentBack?: boolean; working?: boolean; pending?: boolean }

const SEEDS: Seed[] = [
  { status: 'search', due: 3, holder: 'Priya Raman', working: true },
  { status: 'search', due: 5, holder: 'Priya Raman' },
  { status: 'search', due: -1.5, holder: 'Priya Raman', tier: 'rush' },
  { status: 'search', due: 20, holder: 'Priya Raman', sentBack: true },
  { status: 'search_qc', due: 6, holder: 'Kiran Rao' },
  { status: 'typing', due: 2, holder: 'Divya Nair', working: true },
  { status: 'typing', due: 9, holder: null },
  { status: 'typing_qc', due: 1, holder: 'Meena Iyer' },
  { status: 'rts', due: 4, holder: 'Sanjay Kumar' },
  { status: 'search', due: 30, holder: null, tier: 'priority' },
  { status: 'search', due: 48, holder: 'Priya Raman', waiting: 'Waiting on county: recorder site is down' },
  { status: 'sent', due: -20, holder: null },
  { status: 'search', due: -3, holder: 'Kiran Rao' },
  { status: 'typing', due: 26, holder: 'Priya Raman' },
  { status: 'search', due: 7, holder: null, tier: 'rush', pending: true },
  { status: 'search', due: 22, holder: null, pending: true },
  { status: 'search', due: 30, holder: null, tier: 'priority', pending: true },
  { status: 'search', due: 44, holder: null, pending: true },
  { status: 'search', due: 46, holder: null, pending: true },
]

const NAMES = ['Johnson', 'Martinez', 'Williams', 'Patel', 'Nguyen', 'Brown', 'Garcia', 'Miller', 'Davis', 'Lopez', 'Wilson', 'Anderson', 'Thomas', 'Moore']

function stagesFor(s: Seed): StageRow[] {
  const at = s.status === 'sent' ? STAGES.length : STAGES.indexOf(s.status as Stage)
  return STAGES.map((stage, i) => ({
    stage,
    status: i < at ? 'finished' : i === at ? (s.working ? 'in_progress' : s.holder ? 'assigned' : 'unplaced') : 'unplaced',
    started_at: i < at || (i === at && s.working) ? hoursFromNow(-6 + i) : null,
    working_since: i === at && s.working ? hoursFromNow(-0.7) : null,
    finished_at: i < at ? hoursFromNow(-5 + i) : null,
    finished_by_id: i < at ? `p${i}` : null,
    finished_by_name: i < at ? PEOPLE[(i + 1) % PEOPLE.length] : null,
    checkpoint_at: null,
    assignee_id: i === at && s.holder ? `p-${s.holder}` : i < at ? `p${i}` : null,
    assignee_name: i === at ? (s.holder ?? null) : i < at ? PEOPLE[(i + 1) % PEOPLE.length] : null,
    planned_on: null,
    placed_by_id: null,
    placed_by_name: null,
    placed_at: null,
    placement_source: null,
    placement_reason: null,
    override_reason: null,
    overridden: [],
    placement_trace: [],
  }))
}

function makeOrder(s: Seed, i: number): Order {
  const [code, client] = CLIENTS[i % CLIENTS.length]!
  const [street, city, state, county] = PLACES[i % PLACES.length]!
  const due = hoursFromNow(s.due)
  const standing: Order['standing'] = s.status === 'sent' ? 'done' : s.waiting ? 'paused' : s.due < 0 ? 'late' : s.due < 4 ? 'soon' : 'open'
  return {
    id: `o${i + 1}`,
    number: `${code}-2026-${String(240 + i).padStart(4, '0')}`,
    client_id: code,
    client_code: code,
    client_name: client,
    product_id: 'fs',
    product_code: i % 3 === 0 ? 'FS' : i % 3 === 1 ? 'CO' : 'TS',
    product_name: i % 3 === 0 ? 'Full search' : i % 3 === 1 ? 'Current owner' : 'Two owner',
    client_file_number: `${NAMES[i % NAMES.length]}-${4100 + i}`,
    tier: s.tier ?? 'standard',
    status: s.waiting ? 'on_hold' : s.status,
    resume_status: s.waiting ? s.status : null,
    standing,
    sla_standing: standing === 'late' ? 'breached' : standing === 'soon' ? 'at_risk' : 'on_track',
    property_street: street,
    property_city: city,
    property_state: state,
    property_zip: null,
    county_id: county,
    received_at: hoursFromNow(s.pending ? -(SEEDS.length - i) * 0.6 : -30 + i),
    promise_hours: 48,
    turnaround_hours: 48,
    due_at: due,
    paused_at: s.waiting ? hoursFromNow(-26) : null,
    delivered_at: s.status === 'sent' ? hoursFromNow(-22) : null,
    delivery_method: s.status === 'sent' ? 'email' : null,
    parcel_number: `${10 + i}-${2040 + i * 7}-000`,
    effective_on: null,
    instructions: i % 4 === 0 ? 'Include all open mortgages and the last vesting deed. Client needs tax status.' : null,
    rate_card_id: null,
    fee: '45.00',
    fee_breakdown: null,
    cancelled_at: null,
    cancelled_by_id: null,
    cancel_reason: null,
    cancel_note: null,
    reopened_at: null,
    reopened_by_id: null,
    reopen_reason: null,
    reopen_note: null,
    lock_version: 1,
    stages: stagesFor(s),
    waiting: s.waiting
      ? { status: 'on_hold', from_status: s.status, waiting_on: 'county', reason: s.waiting.replace(/^Waiting on county: /, ''), started_at: hoursFromNow(-26), set_by_id: null, set_by_name: s.holder ?? null }
      : null,
    holder_id: s.holder ? `p-${s.holder}` : null,
    holder_name: s.holder ?? null,
    holder_state: s.working ? 'working' : s.holder ? 'idle' : null,
    sent_back: !!s.sentBack,
    charge_count: 0,
    give_out_pending: !!s.pending,
  }
}

let orders: Order[] = SEEDS.map(makeOrder)
const notes: Record<string, Note[]> = {
  o4: [{ id: 'n1', body: 'QC: the 2019 mortgage release is missing. Please add it and the chain of title.', visibility: 'internal', author_id: 'p-Kiran', author_name: 'Kiran Rao', created_at: hoursFromNow(-3) }],
}
const activity: Record<string, Activity[]> = {}
const DEMO_QR = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 39 39" shape-rendering="crispEdges"><path fill="#ffffff" d="M0 0h39v39H0z"/><path stroke="#000000" d="M1 1.5h7m1 0h1m1 0h1m2 0h1m3 0h1m1 0h1m1 0h1m2 0h3m1 0h1m1 0h7M1 2.5h1m5 0h1m1 0h2m2 0h1m1 0h1m1 0h1m2 0h1m1 0h1m1 0h3m4 0h1m5 0h1M1 3.5h1m1 0h3m1 0h1m1 0h1m2 0h1m1 0h1m4 0h1m2 0h5m1 0h2m1 0h1m1 0h3m1 0h1M1 4.5h1m1 0h3m1 0h1m2 0h6m1 0h4m5 0h1m1 0h1m2 0h1m1 0h3m1 0h1M1 5.5h1m1 0h3m1 0h1m1 0h1m7 0h1m2 0h2m2 0h1m1 0h4m1 0h1m1 0h3m1 0h1M1 6.5h1m5 0h1m2 0h1m2 0h2m1 0h1m1 0h2m1 0h1m1 0h2m1 0h2m3 0h1m5 0h1M1 7.5h7m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h7M10 8.5h1m2 0h1m1 0h1m1 0h1m1 0h2m2 0h4m1 0h2M1 9.5h1m2 0h8m2 0h2m3 0h5m5 0h2m2 0h1m1 0h3M2 10.5h1m2 0h1m2 0h2m1 0h3m3 0h1m1 0h1m1 0h2m1 0h3m1 0h4m2 0h3M3 11.5h2m1 0h2m1 0h3m2 0h1m1 0h4m1 0h3m1 0h1m1 0h2m3 0h2m3 0h1M5 12.5h1m4 0h3m1 0h2m1 0h3m5 0h1m1 0h3m4 0h4M1 13.5h1m2 0h5m1 0h4m2 0h2m2 0h2m1 0h1m1 0h1m2 0h5m4 0h1M3 14.5h1m1 0h1m2 0h3m1 0h1m1 0h1m1 0h2m1 0h1m1 0h3m2 0h1m1 0h1m3 0h2M2 15.5h2m1 0h4m1 0h4m2 0h1m2 0h2m4 0h1m2 0h10M2 16.5h1m2 0h2m2 0h1m1 0h2m1 0h1m1 0h5m1 0h2m1 0h1m1 0h1m1 0h2m3 0h2M1 17.5h1m1 0h6m2 0h2m1 0h3m1 0h1m5 0h1m2 0h3m4 0h4M1 18.5h2m6 0h1m3 0h1m1 0h1m2 0h2m2 0h2m1 0h1m2 0h1m4 0h3M1 19.5h1m2 0h1m1 0h4m1 0h3m1 0h1m1 0h2m2 0h1m1 0h1m2 0h1m2 0h1m2 0h1m1 0h2m1 0h1M1 20.5h1m1 0h2m1 0h1m2 0h2m1 0h2m1 0h3m1 0h1m1 0h1m3 0h3m2 0h1m1 0h2m2 0h1M1 21.5h3m2 0h2m2 0h1m1 0h2m4 0h1m1 0h1m3 0h1m2 0h1m2 0h2m1 0h1m2 0h1M1 22.5h1m1 0h1m1 0h1m2 0h2m3 0h1m2 0h1m1 0h3m1 0h1m1 0h2m1 0h2m1 0h1m2 0h1m1 0h2M2 23.5h1m1 0h2m1 0h1m1 0h3m1 0h2m1 0h4m1 0h1m2 0h3m1 0h1m2 0h1m1 0h1m3 0h1M3 24.5h1m5 0h2m1 0h2m1 0h2m3 0h2m1 0h1m1 0h2m4 0h1m1 0h3M1 25.5h1m1 0h5m3 0h1m1 0h3m3 0h2m2 0h2m1 0h3m1 0h3m3 0h2M1 26.5h2m3 0h1m1 0h2m1 0h1m7 0h1m1 0h1m1 0h3m2 0h3m2 0h3M1 27.5h2m2 0h4m1 0h2m2 0h1m1 0h1m3 0h1m2 0h2m1 0h6m1 0h1m1 0h3M1 28.5h1m1 0h1m2 0h1m2 0h2m1 0h4m1 0h1m2 0h1m4 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h2M1 29.5h1m1 0h2m1 0h5m2 0h1m2 0h2m3 0h1m1 0h1m2 0h1m2 0h7M9 30.5h4m3 0h2m1 0h3m3 0h1m2 0h2m3 0h4M1 31.5h7m1 0h3m3 0h2m2 0h2m1 0h1m1 0h1m2 0h1m1 0h1m1 0h1m1 0h1m1 0h1m1 0h1M1 32.5h1m5 0h1m1 0h1m3 0h5m1 0h4m3 0h1m1 0h2m3 0h2m1 0h2M1 33.5h1m1 0h3m1 0h1m1 0h2m1 0h1m4 0h1m1 0h3m1 0h1m4 0h6m2 0h2M1 34.5h1m1 0h3m1 0h1m1 0h3m1 0h2m3 0h4m2 0h2m2 0h1m1 0h2m3 0h1M1 35.5h1m1 0h3m1 0h1m2 0h1m2 0h2m3 0h1m2 0h3m1 0h1m3 0h2m1 0h3m1 0h2M1 36.5h1m5 0h1m2 0h1m1 0h3m1 0h1m1 0h1m1 0h1m2 0h2m2 0h1m2 0h2m4 0h2M1 37.5h7m1 0h2m1 0h1m1 0h2m1 0h1m3 0h1m2 0h2m1 0h3m1 0h1m1 0h3m1 0h1"/></svg>`
const second = { authenticator: false, left: 0, steppedAt: 0 }
const factors = () => ({ authenticator: second.authenticator, passkeys: [], recovery_codes_left: second.left })
const stepped = () => {
  if (Date.now() - second.steppedAt > 5 * 60_000) throw Object.assign(new Error('Confirm it is you first.'), { code: 'auth.step_up_required' })
}
const costs: Record<string, OrderCost[]> = {}
const WAIT_CODES = ['doc_req', 'clarification', 'fee_approval', 'eff_date', 'on_hold']
const held = (o: Order) => isWaitCode(o.status)
let session: Me | null = null
let punches: Today['punches'] = []

const NEXT: Record<string, string> = { search: 'search_qc', search_qc: 'typing', typing: 'typing_qc', typing_qc: 'rts', rts: 'sent' }
const BACK: Record<string, string> = { search_qc: 'search', typing_qc: 'typing' }

function targetsFor(o: Order): Target[] {
  if (held(o)) return [{ code: o.resume_status ?? 'search', kind: 'main', needs_reason: false, needs_rating: false }, ...WAIT_CODES.filter((w) => w !== o.status).map((w) => ({ code: w, kind: 'exception' as const, needs_reason: w === 'on_hold', needs_rating: false }))]
  const next = NEXT[o.status]
  if (!next) return []
  const qc = o.status.endsWith('_qc')
  const out: Target[] = [{ code: next, kind: next === 'sent' ? 'terminal' : 'main', needs_reason: false, needs_rating: qc }]
  const back = BACK[o.status]
  if (back) out.push({ code: back, kind: 'exception', needs_reason: true, needs_rating: true })
  for (const w of WAIT_CODES) out.push({ code: w, kind: 'exception', needs_reason: w === 'on_hold', needs_rating: false })
  return out
}

function log(o: Order, kind: string, from: string | null, to: string | null, reason?: string | null) {
  const list = activity[o.id] ?? []
  list.unshift({ id: `a${Date.now()}`, kind, from_status_code: from, to_status_code: to, reason: reason ?? null, note: null, data: {}, actor_id: null, actor_name: session?.name ?? null, occurred_at: new Date().toISOString() })
  activity[o.id] = list
}

const mine = (o: Order) => o.holder_name === session?.name

const coming = (o: Order) => o.standing !== 'done' && !held(o) && !o.status.endsWith('_qc') && Number(o.id.replace(/\D/g, '') || 0) % 3 === 0

function list(view: string, q?: string, stage?: string[]): OrderList {
  const lead = !!session?.capabilities.includes('orders.view.all')
  const open = orders.filter((o) => o.standing !== 'done' && o.standing !== 'canceled')
  const byView: Record<string, (o: Order) => boolean> = {
    open: (o) => o.standing !== 'done',
    late: (o) => o.standing === 'late',
    due_soon: (o) => o.standing === 'soon',
    waiting: (o) => held(o) && (lead || mine(o)),
    nobody: (o) => o.standing !== 'done' && !o.holder_name,
    delivered: (o) => o.standing === 'done',
    all: () => true,
    mine_now: (o) => mine(o) && o.standing !== 'done',
    to_check: (o) => o.status.endsWith('_qc') && (lead || mine(o)),
    coming: (o) => !mine(o) && coming(o),
    finished: (o) => o.standing === 'done',
  }
  const visible = lead ? orders : orders.filter((o) => mine(o) || coming(o))
  const text = (q ?? '').trim().toLowerCase()
  const rows = visible
    .filter(byView[view] ?? byView.open!)
    .filter((o) => !stage?.length || stage.includes(o.status === 'on_hold' ? (o.resume_status ?? '') : o.status))
    .filter((o) => !text || [o.number, o.client_file_number, o.property_street, o.property_city, o.county_id, o.client_name].some((v) => v?.toLowerCase().includes(text)))
    .sort((a, b) => a.due_at.localeCompare(b.due_at))
  const stageCounts: Record<string, number> = {}
  for (const o of open) stageCounts[o.resume_status ?? o.status] = (stageCounts[o.resume_status ?? o.status] ?? 0) + 1
  const viewCounts = Object.fromEntries(Object.entries(byView).map(([k, f]) => [k, visible.filter(f).length]))
  return { rows, total: rows.length, next: null, counts: { view: viewCounts, stage: stageCounts, due: {}, with: {}, client: {}, product: {}, tier: {}, county: {}, state: {}, signal: {} } }
}

const find = (id: string) => {
  const o = orders.find((x) => x.id === id)
  if (!o) throw new Error('That order is no longer on file.')
  return o
}

const update = (id: string, f: (o: Order) => Order) => {
  orders = orders.map((o) => (o.id === id ? f({ ...o, lock_version: o.lock_version + 1 }) : o))
}

const PAYSLIPS: Payslip[] = ['2026-11', '2026-10', '2026-09', '2026-08'].map((m, i) => ({
  payslip_id: `ps${i}`,
  month: `${m}-01`,
  gross: (42000 + (i === 0 ? 1800 : 0)).toFixed(2),
  deductions: (3960 + (i === 0 ? 150 : 0)).toFixed(2),
  net: (38040 + (i === 0 ? 1650 : 0)).toFixed(2),
  published_at: `${m}-28T10:00:00Z`,
}))

const chat = makeChat({
  me: () => session,
  orders: () => orders,
  note: (orderId, body) => {
    notes[orderId] = [...(notes[orderId] ?? []), { id: `n${Date.now()}`, body, visibility: 'internal', author_id: 'me', author_name: session?.name ?? null, created_at: new Date().toISOString() }]
  },
})

const stageOf = (o: Order): Stage => (o.status === 'on_hold' ? (o.resume_status ?? 'search') : o.status) as Stage

const unplaced = () => orders.filter((o) => o.standing !== 'done' && o.standing !== 'canceled' && !o.holder_name && !o.give_out_pending)

const CAUSES: Record<string, { title: string; advice: string; rule: string }> = {
  search: { title: 'No searcher had room', advice: 'Every searcher for this client was at the day’s target. Give it to someone by hand, or raise a target.', rule: 'Searchers for this client, most room first' },
  typing: { title: 'No typist for this product', advice: 'Nobody in Typing is set up for this product yet. Pick someone by hand.', rule: 'Typists who do this product' },
}

type Placed = { source: string; by: string | null; at: string; reason: string | null; trace: PlacementStep[] }
const placed = new Map<string, Placed>()

const deptOf = (stage: Stage) => roster.DEPARTMENTS.find((d) => d.code === stage) ?? roster.DEPARTMENTS[0]!

function traceFor(stage: Stage, pick: { name: string; room: number; target: number }) {
  const all = roster.capacityNow(loadOf).people.filter((p) => p.departments.includes(deptOf(stage).name))
  const here = all.filter((p) => p.available && !p.away)
  const room = here.filter((p) => p.room > 0)
  return [
    { rule: 'department', left: all.length, note: '' },
    { rule: 'availability', left: here.length, note: '' },
    { rule: 'target', left: room.length, note: '' },
    { rule: 'emptiest', left: 1, note: `Most room: ${pick.name} with ${pick.room} of ${pick.target}` },
  ]
}

function placeOn(orderId: string, stage: Stage, who: { id: string; name: string }, how: Omit<Placed, 'at'> = { source: 'manual', by: session?.name ?? null, reason: 'Picked by hand', trace: [] }) {
  placed.set(`${orderId}-${stage}`, { ...how, at: new Date().toISOString() })
  update(orderId, (o) => ({
    ...o,
    holder_id: who.id,
    holder_name: who.name,
    holder_state: 'idle',
    give_out_pending: false,
    stages: o.stages.map((st) => (st.stage === stage ? { ...st, status: 'assigned', assignee_id: who.id, assignee_name: who.name, placed_by_id: session?.account_id ?? null, placed_by_name: session?.name ?? null, placed_at: new Date().toISOString() } : st)),
  }))
}

function loadOf(name: string) {
  return orders.filter((o) => o.holder_name === name && o.standing !== 'done').length
}

const pendingOrders = () =>
  orders
    .filter((o) => o.give_out_pending && o.standing !== 'done' && o.standing !== 'canceled')
    .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || a.due_at.localeCompare(b.due_at))

const TIER_RANK: Record<Order['tier'], number> = { rush: 0, priority: 1, standard: 2 }

function planGiveOut(ids: string[], commit: boolean): GiveOut {
  const want = new Set(ids)
  const rows = pendingOrders().filter((o) => want.has(o.id))
  const skipped = ids.filter((id) => !rows.some((o) => o.id === id)).map((id) => orders.find((o) => o.id === id)?.number ?? id)
  const extra = new Map<string, number>()
  const out = rows.map((o) => {
    const stage = stageOf(o)
    const d = deptOf(stage)
    const people = roster
      .capacityNow(loadOf)
      .people.filter((p) => p.departments.includes(d.name) && p.available && !p.away)
      .map((p) => ({ ...p, load: p.load + (extra.get(p.staff_member_id) ?? 0) }))
      .map((p) => ({ ...p, room: p.target - p.load }))
      .filter((p) => p.room > 0)
      .sort((a, b) => b.room - a.room || a.name.localeCompare(b.name))
    const pick = people[0]
    const checkpoint_at = new Date(Math.min(new Date(o.due_at).getTime() - 4 * 3_600_000, Date.now() + 8 * 3_600_000)).toISOString()
    const base = { stage, checkpoint_at, department_name: d.name, day: roster.capacityNow(loadOf).day }
    const st: GiveOutStage = pick
      ? { ...base, person_id: pick.staff_member_id, person_name: pick.name, level_name: `Level ${(pick.target % 3) + 1}`, load: pick.load + 1, target: pick.target, reason: `Most room in ${d.name}: ${pick.room} of ${pick.target} left`, cause: null, advice: null, trace: traceFor(stage, pick) }
      : { ...base, person_id: null, person_name: null, level_name: null, load: null, target: null, reason: `Everyone in ${d.name} is at their daily target or away.`, cause: 'no_room', advice: 'Give it to someone by hand on Nobody on it, or raise a target.', trace: [] }
    if (pick && !commit) extra.set(pick.staff_member_id, (extra.get(pick.staff_member_id) ?? 0) + 1)
    if (commit) {
      if (pick) placeOn(o.id, stage, { id: pick.staff_member_id, name: pick.name }, { source: 'given_out', by: session?.name ?? null, reason: st.reason, trace: st.trace })
      else update(o.id, (x) => ({ ...x, give_out_pending: false }))
    }
    return { order_id: o.id, number: o.number, client_name: o.client_name, product_name: o.product_name, tier: o.tier, due_at: o.due_at, stages: [st] }
  })
  return { orders: out, skipped }
}

let made = 0
const intake = makeIntake({
  orders: () => orders,
  me: () => (session ? { id: session.account_id, name: session.name } : null),
  create: (d) => {
    made += 1
    const base = makeOrder({ status: 'search', due: d.tier === 'rush' ? 20 : 44, holder: null, tier: d.tier }, orders.length)
    const code = d.client_id ?? base.client_id
    const o: Order = {
      ...base,
      id: `o-new-${made}`,
      number: `${code}-2026-${String(300 + made).padStart(4, '0')}`,
      client_id: code,
      client_code: code,
      client_name: CLIENTS.find(([c]) => c === code)?.[1] ?? base.client_name,
      client_file_number: d.client_file_number ?? base.client_file_number,
      property_street: d.property_street ?? base.property_street,
      property_city: d.property_city ?? base.property_city,
      property_state: d.property_state ?? base.property_state,
      property_zip: d.property_zip,
      county_id: d.county_id,
      parcel_number: d.parcel_number,
      received_at: new Date().toISOString(),
      give_out_pending: true,
    }
    orders = [o, ...orders]
    return o
  },
})

export const demo: Source = {
  ...chat,
  demo: true,
  async signIn(email, password) {
    await wait(400)
    const key = email.trim().toLowerCase()
    if (!DEMO_USERS[key] || password.length < 4) throw new Error('Email or password is not right. In the demo, use staff@demo, lead@demo, hr@demo or admin@demo with any password.')
    pending = key
    if (!second.authenticator) {
      session = meFor(key)
      return { kind: 'signed_in' }
    }
    return { kind: 'code', methods: ['totp', 'email_code', 'recovery_code'] }
  },
  async verify(_method, code) {
    await wait(400)
    if (code.replace(/\D/g, '') !== '123456') throw new Error('That code is not right. In the demo the code is 123456.')
    session = meFor(pending ?? 'staff@demo')
  },
  async resendCode() {
    await wait(400)
  },
  async forgotPassword() {
    await wait(500)
  },
  async secondFactors() {
    await wait()
    return factors()
  },
  async startAuthenticator() {
    await wait()
    stepped()
    return { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Title%20CRM:staff%40demo?secret=JBSWY3DPEHPK3PXP&issuer=Title%20CRM', qr_svg: DEMO_QR }
  },
  async confirmAuthenticator(code) {
    await wait(400)
    stepped()
    if (code.replace(/\D/g, '') !== '123456') throw new Error('That code did not match. In the demo the code is 123456.')
    second.authenticator = true
    return factors()
  },
  async removeAuthenticator() {
    await wait()
    stepped()
    second.authenticator = false
    second.left = 0
    return factors()
  },
  async newRecoveryCodes() {
    await wait(500)
    stepped()
    second.left = 10
    return Array.from({ length: 10 }, (_, i) => `${(0x4f3a + i * 7919).toString(16).slice(-4)}-${(0x9c21 + i * 3301).toString(16).slice(-4)}-${(0x21d7 + i * 6007).toString(16).slice(-4)}`)
  },
  async stepUp(kind, value) {
    await wait(400)
    if (kind === 'password' ? value.length < 4 : value.replace(/\W/g, '').length < 6 || (kind === 'totp' && value !== '123456')) throw new Error(kind === 'password' ? 'That password is not right.' : 'That code is not right. In the demo the code is 123456.')
    second.steppedAt = Date.now()
  },
  async me() {
    await wait(120)
    return session
  },
  async signOut() {
    session = null
  },
  async orders(q) {
    await wait()
    return list(q.view, q.q, q.stage)
  },
  async order(id) {
    await wait()
    const o = find(id)
    const may = o.standing !== 'done' && (mine(o) || !!session?.capabilities.includes('orders.view.all'))
    const at = o.stages.find((s) => s.stage === (o.resume_status ?? o.status))
    const detail: OrderDetail = {
      ...o,
      events: [],
      buyers: [`${o.client_file_number?.split('-')[0] ?? 'Buyer'} Family Trust`],
      sellers: ['Estate of R. Holloway'],
      notes: notes[o.id] ?? [],
      costs: costs[o.id] ?? [],
      activity: [
        ...(activity[o.id] ?? []),
        { id: 'a0', kind: 'created', from_status_code: null, to_status_code: 'search', reason: null, note: null, data: {}, actor_id: null, actor_name: 'Order inbox', occurred_at: o.received_at },
      ],
      viewer: {
        targets: may ? targetsFor(o) : [],
        may_start: may && at?.status === 'assigned' && mine(o),
        may_note: may,
        may_rate: may && o.status.endsWith('_qc'),
        may_add_charge: may && o.standing !== 'done',
        refusals: may ? {} : { move: 'Only the person working this stage, or a lead, can move it.' },
      },
    }
    return detail
  },
  async start(order, stage) {
    await wait()
    update(order.id, (o) => ({ ...o, holder_state: 'working', stages: o.stages.map((s) => (s.stage === stage ? { ...s, status: 'in_progress', started_at: s.started_at ?? new Date().toISOString(), working_since: new Date().toISOString() } : s)) }))
    log(order, 'started', order.status, order.status)
  },
  async move(order, input) {
    await wait()
    const from = order.status
    update(order.id, (o) => {
      if (isWaitCode(input.to))
        return { ...o, status: input.to, resume_status: held(o) ? o.resume_status : o.status, standing: 'paused', holder_state: 'idle', stages: o.stages.map((s) => (s.status === 'in_progress' ? { ...s, status: 'assigned', working_since: null } : s)), waiting: { status: input.to, from_status: held(o) ? (o.resume_status ?? o.status) : o.status, waiting_on: input.waitingOn ?? WAITS[input.to]?.on ?? 'client', reason: input.reason ?? null, started_at: new Date().toISOString(), set_by_id: null, set_by_name: session?.name ?? null } }
      const to = input.to
      const idx = STAGES.indexOf(to as Stage)
      const holder = to === 'sent' ? null : (PEOPLE[(idx + 2) % PEOPLE.length] ?? null)
      return {
        ...o,
        status: to,
        resume_status: null,
        waiting: null,
        standing: to === 'sent' ? 'done' : o.standing === 'paused' ? 'open' : o.standing,
        delivered_at: to === 'sent' ? new Date().toISOString() : null,
        sent_back: !!BACK[from] && BACK[from] === to,
        holder_name: held(o) ? o.holder_name : holder,
        holder_state: 'idle',
        delivery_method: to === 'sent' ? (input.delivery ?? 'email') : o.delivery_method,
        stages: held(o) ? o.stages : stagesFor({ status: to, due: 0, holder }),
      }
    })
    log(order, 'moved', from, input.to, input.reason)
  },
  async pause(order, stage) {
    await wait()
    update(order.id, (o) => ({ ...o, holder_state: 'idle', stages: o.stages.map((s) => (s.stage === stage ? { ...s, status: 'assigned', working_since: null } : s)) }))
    log(order, 'paused', order.status, order.status)
  },
  async removeNote(order, noteId) {
    await wait()
    notes[order.id] = (notes[order.id] ?? []).filter((n) => n.id !== noteId)
  },
  async addCost(order, cost) {
    await wait()
    const row: OrderCost = { id: `c${Date.now()}`, description: cost.description, amount: cost.amount, billable: cost.billable, kind: cost.kind, payee: cost.payee ?? null, paid_how: cost.paid_how ?? null, has_receipt: cost.has_receipt, recorded_by_id: 'me', recorded_by_name: session?.name ?? null, created_at: new Date().toISOString() } as OrderCost
    costs[order.id] = [...(costs[order.id] ?? []), row]
    update(order.id, (o) => ({ ...o, charge_count: o.charge_count + 1 }))
  },
  async addNote(order, body) {
    await wait()
    notes[order.id] = [...(notes[order.id] ?? []), { id: `n${Date.now()}`, body, visibility: 'internal', author_id: session?.account_id ?? 'me', author_name: session?.name ?? null, created_at: new Date().toISOString() }]
  },
  async today() {
    await wait()
    const first = punches.find((p) => p.direction === 'in')
    const last = [...punches].reverse()[0]
    const on = last?.direction === 'in'
    const worked = punches.reduce((acc, p, i) => {
      if (p.direction !== 'in') return acc
      const end = punches[i + 1]?.punched_at ?? new Date().toISOString()
      return acc + (Date.parse(end) - Date.parse(p.punched_at)) / 60000
    }, 0)
    return {
      day: {
        staff_member_id: 'me',
        work_on: new Date().toISOString().slice(0, 10),
        status: punches.length ? (on ? 'in_progress' : 'present') : 'upcoming',
        shift_id: 's1',
        shift_name: 'Day shift 9:30 AM to 6:30 PM',
        first_in: first?.punched_at ?? null,
        last_out: on ? null : (last?.punched_at ?? null),
        worked_minutes: Math.round(worked),
        late_minutes: 0,
        overtime_minutes: 0,
        missing: null,
        flagged: false,
        holiday: false,
        location: null,
      },
      punches,
      on_the_clock: on,
      staff_tz: 'Asia/Kolkata',
      last_location: null,
    }
  },
  async punch(p) {
    await wait()
    punches = [...punches, { id: `pu${punches.length}`, staff_member_id: 'me', direction: p.direction, punched_at: new Date().toISOString(), work_on: new Date().toISOString().slice(0, 10), source: 'mobile', site_id: p.location === 'office' ? 'office' : null, flag_reason: p.latitude === undefined ? 'no_location' : null, located: p.latitude !== undefined }]
  },
  async balances() {
    await wait()
    const b = (code: string, name: string, left: number, taken: number, paid = true) => ({ leave_type_id: code, code, name, paid, is_comp_off: false, year_start: '2026-04-01', year_end: '2027-03-31', opening: 0, earned: left + taken, taken, pending: 0, expired: 0, left })
    return { staff_member_id: 'me', full_name: session?.name ?? '', days_per_month: 1.5, days_per_month_override: null, balances: [b('CL', 'Casual leave', 5, 3), b('SL', 'Sick leave', 6, 1), b('EL', 'Earned leave', 9.5, 2), b('LOP', 'Unpaid leave', 0, 0, false)] }
  },
  async payslips() {
    await wait()
    return PAYSLIPS
  },
  async dashboard() {
    await wait()
    const open = orders.filter((o) => o.standing !== 'done')
    const by: Record<string, number> = {}
    for (const o of open) by[o.status] = (by[o.status] ?? 0) + 1
    return {
      throughput: { received_today: 18, received_week: 96, delivered_today: 11, delivered_week: 81 },
      on_time: { delivered: 81, late: 4, rate_bps: 9530, target_bps: 9500, meets_target: true },
      open_orders: open.length,
      open_by_status: Object.entries(by).map(([status, count]) => ({ status, count })),
      past_due: open.filter((o) => o.standing === 'late').length,
      due_within_4h: open.filter((o) => o.standing === 'soon').length,
      at_risk: open.filter((o) => o.sla_standing === 'at_risk').length,
      unassigned: open.filter((o) => !o.holder_name && !o.give_out_pending).length,
      to_give_out: pendingOrders().length,
      department_load: [
        { department_id: 'd1', code: 'SR', name: 'Search', open_orders: by.search ?? 0, late_orders: 1, people: 6 },
        { department_id: 'd2', code: 'TY', name: 'Typing', open_orders: by.typing ?? 0, late_orders: 0, people: 4 },
        { department_id: 'd3', code: 'QC', name: 'QC', open_orders: (by.search_qc ?? 0) + (by.typing_qc ?? 0), late_orders: 0, people: 3 },
      ],
      top_clients: CLIENTS.map(([code, name], i) => ({ client_id: code, code, name, orders: 40 - i * 8, revenue: null })),
      money: null,
    }
  },
  async notifications() {
    await wait()
    biz.linkNotifications(orders.filter((o) => o.standing === 'late').map((o) => ({ id: o.id, number: o.number, holder: o.holder_name ?? null })))
    const items = session?.capabilities.some((k) => k === 'dashboard.view' || k === 'audit.view') ? biz.notifications : biz.notifications.filter((n) => n.kind === 'security_alert')
    return { items: items.map((n) => ({ ...n })), unread_count: items.filter((n) => !n.read_at).length, next_before_at: null, next_before_id: null }
  },
  async roles() {
    await wait()
    return roster.roleList()
  },
  async staff() {
    await wait()
    return roster.staffList()
  },
  async departments() {
    await wait(100)
    return roster.DEPARTMENTS
  },
  async staffMember(id) {
    await wait()
    const s = roster.staffList().find((x) => x.id === id)
    if (!s) throw new Error('That person is no longer on file.')
    return s
  },
  async staffHistory(id) {
    await wait()
    return roster.historyOf(id)
  },
  async days(range, staffId) {
    await wait()
    return roster.daysIn(range, staffId)
  },
  async punches(range, staffId) {
    await wait()
    return roster.punchesIn(range, staffId)
  },
  async signIns(accountId) {
    await wait()
    return roster.signInsFor(accountId).slice(0, 100)
  },
  async quality(range, personId) {
    await wait()
    return roster.qualityIn(range, personId)
  },
  async timeWorked(range, personId) {
    await wait()
    return roster.timeWorkedIn(range, personId)
  },
  async capacity() {
    await wait()
    return roster.capacityNow((name) => orders.filter((o) => o.holder_name === name && o.standing !== 'done').length)
  },
  async desk(departmentId) {
    await wait()
    const now = Date.now()
    const open = (name: string) => orders.filter((o) => o.holder_name === name && o.standing !== 'done' && o.standing !== 'canceled')
    const people = roster.SEEDS.filter((s) => s.target > 0)
      .map((s, i) => {
        const held = open(s.name)
        const here = s.today === 'in' || s.today === 'late' || s.today === 'home'
        const on = here ? (held.find((o) => o.holder_state === 'working') ?? (i % 3 ? held[0] : undefined)) : undefined
        const state: DeskState = s.today === 'leave' ? 'leave' : s.today === 'left' ? 'done' : !here ? 'off' : on ? 'working' : held.length ? 'idle' : 'waiting'
        const lateBy = i === 1 ? 3 : -2.5 - i
        return {
          account_id: roster.accountOf(s.key),
          name: s.name,
          department_ids: s.dept.map((d) => `d-${d}`),
          state,
          working: on ? { order_id: on.id, number: on.number, address: `${on.property_street}, ${on.property_city}, ${on.property_state}`, stage: stageOf(on), since: new Date(now - (i + 2) * 11 * 60_000).toISOString(), checkpoint_at: new Date(now - lateBy * 3_600_000).toISOString() } : null,
          last_action_at: here ? new Date(now - (i + 1) * 7 * 60_000).toISOString() : null,
          last_action: here ? 'Saved notes' : null,
          to_do: held.length,
          behind: held.filter((o) => new Date(o.due_at).getTime() < now).length,
          finished_today: here || s.today === 'left' ? ((i * 5 + 3) % 9) + 2 : 0,
        }
      })
      .filter((p) => !departmentId || p.department_ids.includes(departmentId))
    return { as_of: new Date(now).toISOString(), departments: roster.DEPARTMENTS.map((d) => ({ id: d.id, name: d.name })), people }
  },
  async loadToday() {
    await wait()
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    return roster.capacityNow(loadOf).people.map((p) => {
      const carried = orders.filter((o) => o.holder_name === p.name && o.standing !== 'done' && new Date(o.received_at) < start).length
      return { id: p.staff_member_id, name: p.name, dept: p.departments[0] ?? 'No department', carried, given: p.load - carried, load: p.load, target: p.target, away: p.away ? 'on leave' : p.available ? null : 'not in yet' }
    })
  },
  async waiting() {
    await wait()
    const rows = pendingOrders()
    return { total: rows.length, orders: rows.map((o) => ({ order_id: o.id, number: o.number, client_name: o.client_name, product_name: o.product_name, tier: o.tier, received_at: o.received_at, due_at: o.due_at, address: `${o.property_street}, ${o.property_city}, ${o.property_state}` })) }
  },
  async giveOutPreview(ids) {
    await wait()
    return planGiveOut(ids, false)
  },
  async giveOut(ids) {
    await wait(600)
    return planGiveOut(ids, true)
  },
  async given(day) {
    await wait()
    const today = roster.capacityNow(loadOf).day
    const on = day ?? today
    const rows: GivenRow[] =
      on !== today
        ? []
        : orders
            .filter((o) => o.holder_name && o.standing !== 'done' && o.standing !== 'canceled')
            .map((o, i) => {
              const stage = stageOf(o)
              const d = deptOf(stage)
              const p = placed.get(`${o.id}-${stage}`)
              const who = roster.SEEDS.find((x) => x.name === o.holder_name)
              const auto = { source: i % 5 === 3 ? 'manual' : 'auto', by: i % 5 === 3 ? 'Arjun Mehta' : null, at: new Date(Math.max(new Date(o.received_at).getTime(), Date.now() - (i + 1) * 37 * 60_000)).toISOString(), reason: i % 5 === 3 ? 'Picked by hand' : 'Most room in the department', trace: traceFor(stage, { name: o.holder_name ?? '', room: 3, target: who?.target ?? 12 }) }
              const h = p ?? auto
              return { order_id: o.id, number: o.number, client_name: o.client_name, product_name: o.product_name, tier: o.tier, due_at: o.due_at, stage, department_id: d.id, department_name: d.name, department_order: d.pipeline_position ?? 0, person_id: who ? roster.staffOf(who.key) : o.holder_id ?? `p-${o.holder_name}`, person_name: o.holder_name ?? '', level_name: who ? `Level ${(who.target % 3) + 1}` : null, source: h.source, placed_by_name: h.by, placed_at: h.at, reason: h.reason, trace: h.trace }
            })
    const cap = roster.capacityNow(loadOf).people
    const ids = [...new Set(rows.map((r) => r.person_id))]
    const people = ids.map((id) => {
      const r = rows.find((x) => x.person_id === id)!
      const c = cap.find((x) => x.name === r.person_name)
      return { person_id: id, staff_member_id: c?.staff_member_id ?? null, person_name: r.person_name, level_name: r.level_name, count: rows.filter((x) => x.person_id === id).length, load: c?.load ?? 0, target: c?.target ?? null }
    })
    return { day: on, rows, people }
  },
  async exceptions() {
    await wait()
    const rows = unplaced()
    const groups = Object.entries(CAUSES)
      .map(([cause, c]) => {
        const stages = rows.filter((o) => (stageOf(o) === 'search' ? 'search' : 'typing') === cause)
        return {
          cause,
          title: c.title,
          advice: c.advice,
          count: stages.length,
          stages: stages.map((o) => ({ order_id: o.id, number: o.number, client_id: o.client_id, stage: stageOf(o), detail: `${o.client_name} · ${o.property_city ?? ''}`, rule: c.rule, received_at: o.received_at, due_at: o.due_at, checkpoint_at: null, trace: [] })),
        }
      })
      .filter((g) => g.count > 0)
    const cap = roster.capacityNow(loadOf)
    return { day: cap.day, total: rows.length, ready: cap.people.filter((p) => p.available && p.room > 0).length, groups }
  },
  async assign(orderId, stage, input) {
    await wait()
    const person = roster.capacityNow(loadOf).people.find((p) => p.staff_member_id === input.staff_member_id)
    if (!person) throw new Error('That person is not on the team any more.')
    const o = find(orderId)
    if (input.expected_assignee_id !== undefined && (o.holder_id ?? null) !== (input.expected_assignee_id ?? null)) throw new Error('Someone else changed this order. Pull down to see who has it now.')
    if (person.away && !input.confirm.includes('away')) throw new NeedsConfirm(`${person.name} is on leave today.`, ['away'])
    if (!person.available && !person.away && !input.confirm.includes('not_in')) throw new NeedsConfirm(`${person.name} has not clocked in yet.`, ['not_in'])
    if (person.room <= 0 && !input.confirm.includes('over_target')) throw new NeedsConfirm(`${person.name} is already at the day’s target of ${person.target}.`, ['over_target'])
    placeOn(orderId, stage, { id: person.staff_member_id, name: person.name })
    log(find(orderId), 'assigned', null, null, person.name)
  },
  async replaceToday() {
    await wait(600)
    let placed = 0
    for (const o of unplaced()) {
      const pick = roster
        .capacityNow(loadOf)
        .people.filter((p) => p.available && p.room > 0)
        .sort((a, b) => b.room - a.room)[0]
      if (!pick) break
      placeOn(o.id, stageOf(o), { id: pick.staff_member_id, name: pick.name })
      placed += 1
    }
    return { placed, replaced: 0, cleared: 0, kept: orders.filter((o) => o.holder_name && o.standing !== 'done').length - placed, carried: unplaced().length }
  },
  async intakeAddress() {
    await wait()
    return intake.address()
  },
  async intakeNames() {
    return { ...demoNames(CLIENTS), counties: Object.fromEntries(PLACES.map((p) => [p[3], `${p[3]}, ${p[2]}`])) }
  },
  async drafts(status) {
    await wait()
    return intake.list(status)
  },
  async draftCount() {
    return intake.count()
  },
  async draft(id) {
    await wait()
    return intake.detail(id)
  },
  async changeDraft(id, change) {
    await wait()
    intake.change(id, change)
  },
  async createFromDraft(id, confirmDuplicate) {
    await wait(500)
    return intake.create(id, confirmDuplicate)
  },
  async applyDraft(id) {
    await wait()
    intake.apply(id)
  },
  async dismissDraft(id, reason) {
    await wait()
    intake.dismiss(id, reason)
  },
  async reopenDraft(id) {
    await wait()
    intake.reopen(id)
  },
  async orderFiles(orderId) {
    await wait()
    return orderFiles(find(orderId))
  },
  async fileData(fileId) {
    await wait(350)
    const own = /^doc-(.+)-(form|policy|tax)$/.exec(fileId)
    if (own) {
      const o = find(own[1])
      return orderPaper(o, own[2], [`${o.client_file_number?.split('-')[0] ?? 'Buyer'} Family Trust`], ['Estate of R. Holloway'])
    }
    const sent = /^(.+)-f(\d+)$/.exec(fileId)
    if (!sent) throw new Error('That file is no longer on file.')
    return draftPaper(intake.detail(sent[1]), Number(sent[2]))
  },
  async leaveRequests(pending) {
    await wait()
    return roster.leaveList(pending)
  },
  async corrections(pending) {
    await wait()
    return roster.correctionList(pending)
  },
  async overtime(pending) {
    await wait()
    return roster.overtimeList(pending)
  },
  async decideLeave(id, decision, note) {
    await wait()
    roster.decideLeave(id, decision, note, session?.account_id ?? '')
  },
  async decideCorrection(id, decision, note) {
    await wait()
    roster.decideCorrection(id, decision, note, session?.account_id ?? '')
  },
  async decideOvertime(id, decision, note) {
    await wait()
    roster.decideOvertime(id, decision, note, session?.account_id ?? '')
  },
  async counties() {
    await wait()
    return biz.counties
  },
  async clients() {
    await wait()
    return biz.clients
  },
  async glance(clientId) {
    await wait()
    return biz.glanceFor(clientId)
  },
  async ageing() {
    await wait()
    return biz.ageing()
  },
  async invoices(status, clientId) {
    await wait()
    return biz.invoiceList(status, clientId)
  },
  async payrollRuns() {
    await wait()
    return biz.payrollRuns
  },
  async payrollCost(runId) {
    await wait()
    const run = biz.payrollRuns.find((r) => r.id === runId)
    const t = biz.PAYROLL_TOTALS[run?.month ?? ''] ?? { gross: 503100, net: 456800 }
    return { month: run?.month ?? '', lines: [], total: t.gross.toFixed(2), net_pay: t.net.toFixed(2), remit: [] }
  },
  async openings() {
    await wait()
    return biz.openings
  },
  async candidates() {
    await wait()
    return biz.candidates.map((c) => ({ ...c }))
  },
  async advanceCandidate(id) {
    await wait()
    biz.moveCandidate(id, 'next')
  },
  async rejectCandidate(id, reason) {
    await wait()
    biz.moveCandidate(id, 'reject', reason)
  },
  async pettyBoxes() {
    await wait()
    return biz.pettyBoxes
  },
  async recordPetty(boxId, input) {
    await wait()
    return biz.recordEntry(boxId, input)
  },
  async search(q) {
    await wait(150)
    const visible = session?.capabilities.includes('orders.view.all') ? orders : orders.filter(mine)
    return searchDemo(q, visible, session?.capabilities ?? [])
  },
  async pettyLedger(boxId) {
    await wait()
    return biz.ledgerFor(boxId)
  },
  async report(kind, range) {
    await wait(400)
    return biz.reportFor(kind, range)
  },
  async readNotification(id) {
    await wait(100)
    biz.readNotifications(id)
  },
}

let pending: string | null = null
