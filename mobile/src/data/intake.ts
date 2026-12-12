import type { Draft, DraftChange, DraftDetail, DraftStatus, IntakeNames, Order, Reading } from './types'

const MIN = 60_000
const ago = (m: number) => new Date(Date.now() - m * MIN).toISOString()

type Wire = DraftChange['confirm'][number]

const src = (quote: string, document = 'Order form') => ({ document, page: 1, box: null, line: null, quote })
const read = (quote: string): Reading => ({ state: 'read', source: src(quote), options: [], by: 'rules' })

type Seed = {
  id: string
  status: DraftStatus
  mins: number
  from: [string, string]
  subject: string
  client: string | null
  file: string | null
  tier: Draft['tier']
  place: [string, string, string, string | null]
  county: string | null
  parcel: string | null
  sellers: string[]
  buyers: string[]
  lender: string | null
  readings: Partial<Record<Wire, Reading>>
  missing?: Wire[]
  instructions?: { text: string; only: boolean }[]
  reading?: boolean
  duplicateOf?: number
  orderOf?: number
  dismissed?: string
  body: string
  files?: string[]
}

const SEEDS: Seed[] = [
  {
    id: 'dr1',
    status: 'needs_review',
    mins: 18,
    from: ['orders@dixonlasseter.example', 'Tanya Brooks'],
    subject: 'Rush title search: 418 Magnolia Ave, Savannah',
    client: 'DLX',
    file: 'Brooks-5521',
    tier: 'rush',
    place: ['418 Magnolia Ave', 'Savannah', 'GA', '31401'],
    county: null,
    parcel: '2-0041-07-012',
    sellers: ['Harold Whitfield', 'June Whitfield'],
    buyers: ['M. Okafor'],
    lender: null,
    readings: {
      client_id: read('Dixon & Lasseter'),
      client_file_number: read('Our file: Brooks-5521'),
      tier: read('RUSH, needed by Friday'),
      property_street: read('418 Magnolia Ave'),
      county_id: {
        state: 'conflict',
        source: src('County: Chatham'),
        options: [
          { value: 'Chatham', from: 'form', source: src('County: Chatham') },
          { value: 'Effingham', from: 'email', source: src('the Effingham County parcel', 'Email') },
        ],
        by: 'rules',
      },
      buyers: { state: 'unsure', source: src('M. Okafor (handwritten)'), options: [], by: 'claude' },
    },
    missing: ['lender'],
    instructions: [
      { text: 'Include the 2019 HOA lien and the last vesting deed.', only: true },
      { text: 'Tax status for 2025 and 2026.', only: false },
    ],
    body: 'Hi team,\n\nPlease run a full search on the attached order. This is a rush, we need it by Friday. Please include the 2019 HOA lien and the last vesting deed. Note this is the Effingham County parcel per the buyer.\n\nThanks,\nTanya',
    files: ['Order form.pdf', 'Prior policy.pdf'],
  },
  {
    id: 'dr2',
    status: 'ready',
    mins: 42,
    from: ['intake@firstkeytitle.example', 'Firstkey Title'],
    subject: 'New order FKT-77 Harbor View Dr, Tampa',
    client: 'FKT',
    file: 'Reyes-2210',
    tier: 'standard',
    place: ['77 Harbor View Dr', 'Tampa', 'FL', '33602'],
    county: 'Hillsborough',
    parcel: '19-29-18-4KL-000003',
    sellers: ['Carla Reyes'],
    buyers: ['Devon Hart', 'Alicia Hart'],
    lender: 'Sunrise Bank',
    readings: {
      client_id: read('Firstkey Title'),
      client_file_number: read('Reyes-2210'),
      property_street: read('77 Harbor View Dr'),
      county_id: read('Hillsborough'),
      buyers: read('Devon Hart and Alicia Hart'),
      sellers: read('Carla Reyes'),
      lender: read('Sunrise Bank'),
    },
    body: 'Please open a current owner search for 77 Harbor View Dr. Order form attached.',
    files: ['FKT order.pdf'],
  },
  {
    id: 'dr3',
    status: 'needs_review',
    mins: 75,
    from: ['ops@northstarabstract.example', 'Northstar Abstract'],
    subject: 'Order for 3021 Oak Ridge Ln, Plano',
    client: 'NST',
    file: 'Nguyen-4102',
    tier: 'standard',
    place: ['3021 Oak Ridge Ln', 'Plano', 'TX', '75023'],
    county: 'Collin',
    parcel: '12-2054-000',
    sellers: ['Linh Nguyen'],
    buyers: [],
    lender: null,
    readings: {
      client_id: read('Northstar Abstract'),
      property_street: read('3021 Oak Ridge Ln'),
      county_id: read('Collin'),
    },
    duplicateOf: 2,
    body: 'Sending this again in case the first one did not come through. Same property as before.',
    files: ['Order.pdf'],
  },
  {
    id: 'dr4',
    status: 'needs_review',
    mins: 2,
    from: ['titles@clearpath.example', 'Clearpath Title'],
    subject: 'Two owner search, 516 W Elm St',
    client: 'CLR',
    file: null,
    tier: 'priority',
    place: ['516 W Elm St', 'Columbus', 'OH', null],
    county: null,
    parcel: null,
    sellers: [],
    buyers: [],
    lender: null,
    readings: {},
    reading: true,
    body: 'Order attached.',
    files: ['scan_0042.pdf'],
  },
  {
    id: 'dr5',
    status: 'created',
    mins: 300,
    from: ['orders@dixonlasseter.example', 'Tanya Brooks'],
    subject: 'Full search, 1408 Magnolia Ave',
    client: 'DLX',
    file: 'Johnson-4100',
    tier: 'standard',
    place: ['1408 Magnolia Ave', 'Savannah', 'GA', null],
    county: 'Chatham',
    parcel: null,
    sellers: [],
    buyers: [],
    lender: null,
    readings: {},
    orderOf: 0,
    body: 'New order attached.',
  },
  {
    id: 'dr6',
    status: 'dismissed',
    mins: 620,
    from: ['billing@clearpath.example', 'Clearpath Title'],
    subject: 'November statement',
    client: 'CLR',
    file: null,
    tier: 'standard',
    place: ['', '', '', null],
    county: null,
    parcel: null,
    sellers: [],
    buyers: [],
    lender: null,
    readings: {},
    dismissed: 'This is a statement, not an order.',
    body: 'Your November statement is attached.',
  },
]

export type IntakeDeps = {
  orders: () => Order[]
  me: () => { id: string; name: string } | null
  create: (d: Draft) => Order
}

export function makeIntake(deps: IntakeDeps) {
  const orderAt = (i: number | undefined) => (i === undefined ? undefined : deps.orders()[i])
  let drafts: DraftDetail[] = SEEDS.map((s) => {
    const dup = orderAt(s.duplicateOf)
    const made = orderAt(s.orderOf)
    return {
      id: s.id,
      status: s.status,
      message: {
        id: `m-${s.id}`,
        received_at: ago(s.mins),
        from_address: s.from[0],
        from_name: s.from[1],
        to_address: 'orders.borassus@in.titlecrm.example',
        subject: s.subject,
        attachments: (s.files ?? []).map((f, i) => ({ id: `${s.id}-f${i}`, filename: f, content_type: 'application/pdf', size: 180_000 + i * 52_000 })),
        attachments_dropped: 0,
      },
      client_id: s.client,
      client_file_number: s.file,
      product_id: 'fs',
      tier: s.tier,
      property_street: s.place[0] || null,
      property_city: s.place[1] || null,
      property_state: s.place[2] || null,
      property_zip: s.place[3],
      county_id: s.county,
      buyers: s.buyers,
      sellers: s.sellers,
      evidence: {},
      missing: s.missing ?? [],
      corrected: [],
      duplicate_of_order_id: dup?.id ?? null,
      duplicate_of_order_number: dup?.number ?? null,
      order_id: made?.id ?? null,
      order_number: made?.number ?? null,
      decided_by_id: s.status === 'created' || s.status === 'dismissed' ? 'acc-arjun' : null,
      decided_at: s.status === 'created' || s.status === 'dismissed' ? ago(s.mins - 10) : null,
      dismiss_reason: s.dismissed ?? null,
      created_at: ago(s.mins),
      parcel_number: s.parcel,
      legal_description: null,
      lender: s.lender,
      former_names: [],
      instructions: (s.instructions ?? []).map((x) => ({ text: x.text, source: null, only_in_email: x.only, stages: ['search'] })),
      readings: s.readings as Record<string, Reading>,
      reading: s.reading ? 'reading' : 'done',
      changes: [],
      applied: false,
      duplicate_of_order_status: dup?.status ?? null,
      duplicate_of_order_version: dup?.lock_version ?? null,
      duplicate_of_order_created_at: dup?.received_at ?? null,
      text_body: s.body,
      problem: null,
      ordered_by_address: s.from[0],
      ordered_by_name: s.from[1],
      client_via: 'sender',
      forwarded_by_client: false,
      kind: s.status === 'dismissed' ? 'not_order' : 'new_order',
      position: 1,
      orders_in_mail: 1,
      automatic: false,
      reasons: null,
      skipped: null,
      history: [],
    }
  })

  const find = (id: string) => {
    const d = drafts.find((x) => x.id === id)
    if (!d) throw new Error('That email is no longer in the inbox.')
    return d
  }
  const put = (id: string, f: (d: DraftDetail) => DraftDetail) => {
    drafts = drafts.map((d) => (d.id === id ? f(d) : d))
  }
  const decided = () => ({ decided_by_id: deps.me()?.id ?? null, decided_at: new Date().toISOString() })
  const strip = (d: DraftDetail): Draft => {
    const { text_body: _, history: __, ...rest } = d
    return rest
  }

  return {
    address: () => ({ address: 'orders.borassus@in.titlecrm.example', created_at: ago(60 * 24 * 90), can_rotate: false, automatic_paused: false }),
    list(status: DraftStatus | 'waiting'): Draft[] {
      const keep = status === 'waiting' ? (d: Draft) => d.status === 'ready' || d.status === 'needs_review' : (d: Draft) => d.status === status
      return drafts.filter(keep).map(strip)
    },
    count: () => drafts.filter((d) => d.status === 'ready' || d.status === 'needs_review').length,
    detail: (id: string) => find(id),
    change(id: string, c: DraftChange) {
      put(id, (d) => {
        const next: DraftDetail = { ...d, readings: { ...d.readings } }
        const wires = Object.keys(c).filter((k) => k !== 'confirm' && k !== 'leave_for_searcher') as Wire[]
        for (const w of wires) {
          Object.assign(next, { [w]: c[w] })
          next.readings[w] = { state: 'typed', source: null, options: [], by: 'rules' }
          next.missing = next.missing.filter((m) => m !== w)
        }
        for (const w of c.confirm) next.readings[w] = { ...(next.readings[w] ?? read('')), state: 'confirmed', options: [] }
        for (const w of c.leave_for_searcher) {
          next.readings[w] = { state: 'left_for_searcher', source: null, options: [], by: 'rules' }
          next.missing = next.missing.filter((m) => m !== w)
        }
        const open = Object.values(next.readings).some((r) => ['conflict', 'unsure', 'unreadable', 'missing'].includes(r.state)) || next.missing.length > 0
        next.status = open ? 'needs_review' : 'ready'
        return next
      })
    },
    create(id: string, confirmDuplicate: boolean) {
      const d = find(id)
      if (d.status === 'created' || d.status === 'dismissed') throw new Error('This email was already handled.')
      if (d.reading === 'reading') throw new Error('Still reading the attachments. Try again in a minute.')
      if (d.duplicate_of_order_number && !confirmDuplicate) throw new Error(`This looks like ${d.duplicate_of_order_number}.`)
      if (!d.client_id) throw new Error('Pick the client first.')
      const o = deps.create(d)
      put(id, (x) => ({ ...x, status: 'created', order_id: o.id, order_number: o.number, ...decided() }))
      return { id: o.id, number: o.number }
    },
    apply(id: string) {
      const d = find(id)
      if (!d.duplicate_of_order_id) throw new Error('There is no order to update.')
      put(id, (x) => ({ ...x, status: 'created', applied: true, order_id: x.duplicate_of_order_id, order_number: x.duplicate_of_order_number, ...decided() }))
    },
    dismiss(id: string, reason: string) {
      if (!reason.trim()) throw new Error('Say why it is not an order.')
      put(id, (x) => ({ ...x, status: 'dismissed', dismiss_reason: reason.trim(), ...decided() }))
    },
    reopen(id: string) {
      put(id, (x) => ({ ...x, status: x.missing.length || Object.values(x.readings).some((r) => r.state === 'conflict' || r.state === 'unsure') ? 'needs_review' : 'ready', dismiss_reason: null, decided_at: null, decided_by_id: null }))
    },
  }
}

export const demoNames = (clients: readonly (readonly [string, string])[]): IntakeNames => ({
  clients: Object.fromEntries(clients),
  products: { fs: 'Full search', co: 'Current owner', ts: 'Two owner' },
  counties: {},
})
