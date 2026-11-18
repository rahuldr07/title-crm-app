import { describe, expect, it } from 'vitest'
import { etWall, historyFrom, istText, orderFrom, workingStage, type Lookups } from '@/domain/orders/orders.map'
import type { WireActivity, WireOrder } from '@/domain/orders/orders.api'

const look: Lookups = {
  clients: new Map([['c1', 'Meridian Group']]),
  products: new Map([['p1', 'FS']]),
  counties: new Map([['k1', 'Cambria']]),
  statuses: (k) => k,
}

const PLACED = { planned_on: null, placed_by_id: null, placed_at: null, placement_source: null, placement_reason: null, override_reason: null, overridden: [], placement_trace: [] }

const wire = (over: Partial<WireOrder> = {}): WireOrder => ({
  id: 'u1',
  number: 'ORD-00001',
  client_id: 'c1',
  product_id: 'p1',
  client_code: 'MGR',
  client_name: 'Meridian',
  product_code: 'FS',
  product_name: 'Full search',
  client_file_number: null,
  tier: 'standard',
  status: 'search',
  resume_status: null,
  standing: 'open',
  sla_standing: 'on_track',
  property_street: '12 Main St',
  property_city: 'Johnstown',
  property_state: 'PA',
  property_zip: null,
  county_id: 'k1',
  received_at: '2026-08-03T14:00:00Z',
  promise_hours: 24,
  turnaround_hours: 24,
  due_at: '2026-08-04T14:00:00Z',
  paused_at: null,
  delivered_at: null,
  delivery_method: null,
  parcel_number: null,
  effective_on: null,
  instructions: null,
  rate_card_id: null,
  fee: null,
  fee_breakdown: null,
  cancelled_at: null,
  cancelled_by_id: null,
  cancel_reason: null,
  cancel_note: null,
  reopened_at: null,
  reopened_by_id: null,
  reopen_reason: null,
  reopen_note: null,
  lock_version: 3,
  sent_back: false,
  charge_count: 0,
  stages: [
    { ...PLACED, stage: 'search', status: 'unplaced', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: '2026-08-03T20:00:00Z', assignee_id: null },
    { ...PLACED, stage: 'search_qc', status: 'finished', started_at: null, working_since: null, finished_at: '2026-08-03T18:00:00Z', finished_by_id: null, checkpoint_at: null, assignee_id: null },
  ],
  ...over,
})

describe('orderFrom', () => {
  it('maps the wire order onto the screen order with names from the lookups', () => {
    const o = orderFrom(wire(), look)
    expect(o).toMatchObject({ id: 'ORD-00001', cl: 'Meridian Group', pr: 'FS', stt: 'search', st: 'PA', co: 'Cambria', prop: '12 Main St, Johnstown', done: false })
    expect(o.a).toEqual({})
  })

  it('maps each placed stage to its assignee so the screens find their holder', () => {
    const o = orderFrom(
      wire({
        stages: [
          { ...PLACED, stage: 'search', status: 'assigned', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: 'acc-1' },
          { ...PLACED, stage: 'search_qc', status: 'unplaced', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: null },
        ],
      }),
      look,
    )
    expect(o.a).toEqual({ Search: 'acc-1' })
    expect(o.srv?.stages.map((s) => s.assignee)).toEqual(['acc-1', null])
  })

  it('reads instants as the Eastern wall clock the screens print', () => {
    const o = orderFrom(wire(), look)
    expect([o.recv.getHours(), o.due.getDate()]).toEqual([10, 4])
    expect(etWall('2026-01-05T05:00:00Z').getHours()).toBe(0)
  })

  it('writes India time with its own wall clock', () => {
    expect(istText('2026-08-03T14:00:00Z')).toBe('08/03/2026 7:30 PM')
  })

  it('keeps the money a string and zero when the account is not priced', () => {
    expect(orderFrom(wire(), look).srv?.feeText).toBeNull()
    expect(orderFrom(wire({ fee: '120.50' }), look).srv?.feeText).toBe('120.50')
  })

  it('carries the lock version and status code the move must echo', () => {
    const o = orderFrom(wire({ status: 'search_qc', lock_version: 7 }), look)
    expect(o.stt).toBe('sq')
    expect(o.srv).toMatchObject({ uuid: 'u1', version: 7, code: 'search_qc' })
  })

  it('marks a sent order done with its delivery time', () => {
    const o = orderFrom(wire({ status: 'sent', standing: 'done', delivered_at: '2026-08-04T13:00:00Z' }), look)
    expect(o.done).toBe(true)
    expect(o.sentAt?.getHours()).toBe(9)
  })

  it('takes the client and product from the order when the books cannot be read', () => {
    const o = orderFrom(wire({ client_id: 'zz', product_id: 'yy', county_id: null }), look)
    expect([o.cl, o.pr, o.co]).toEqual(['Meridian', 'FS', ''])
  })

  it('maps stage checkpoints and finished stages', () => {
    const stages = orderFrom(wire(), look).srv?.stages ?? []
    expect(stages.map((s) => [s.name, s.status, s.checkpoint !== null])).toEqual([
      ['Search', 'unplaced', true],
      ['Search QC', 'finished', false],
    ])
  })

  it('counts a cancelled order as closed work, not open', () => {
    const o = orderFrom(wire({ status: 'canceled', standing: 'canceled', cancelled_at: '2026-08-03T15:00:00Z' }), look)
    expect(o.done).toBe(true)
    expect(orderFrom(wire({ status: 'hold', standing: 'paused' }), look).done).toBe(false)
  })

  it('flags a paused clock', () => {
    expect(orderFrom(wire({ status: 'hold', paused_at: '2026-08-03T15:00:00Z', standing: 'paused' }), look).flag).toMatch(/clock stopped/)
  })
})

describe('historyFrom', () => {
  const event = (over: Partial<WireActivity>): WireActivity => ({
    id: 'e1',
    kind: 'moved',
    from_status_code: 'search',
    to_status_code: 'hold',
    reason: 'Client asked',
    note: null,
    data: {},
    actor_id: null,
    actor_name: null,
    occurred_at: '2026-08-03T14:00:00Z',
    ...over,
  })

  it('reads a move with its reason', () => {
    const [row] = historyFrom([event({})], look, () => 'Ana')
    expect(row?.slice(1)).toEqual(['Moved to hold', 'Ana', 'from search · Client asked'])
  })

  it('reads creation, cancellation and reopening', () => {
    const rows = historyFrom(
      [event({ kind: 'created', to_status_code: 'search' }), event({ kind: 'cancelled' }), event({ kind: 'reopened', to_status_code: 'upload' })],
      look,
      () => 'system',
    )
    expect(rows.map((r) => r[1])).toEqual(['Order received', 'Order cancelled', 'Reopened into upload'])
  })

  it('reads a rating, a placement and a change in words', () => {
    const rows = historyFrom(
      [
        event({ kind: 'rated', reason: null, note: 'Missed a lien', data: { ...PLACED, stage: 'search', overall: '4.50' } }),
        event({ kind: 'placed', reason: null, data: { ...PLACED, stage: 'typing', to: 'a2' } }),
        event({ kind: 'placed', reason: null, data: { ...PLACED, stage: 'typing', to: null } }),
        event({ kind: 'changed', reason: null, data: { fields: ['borrower_name', 'loan_amount'] } }),
      ],
      look,
      (id) => (id === 'a2' ? 'Ravi' : 'Ana'),
    )
    expect(rows.map((r) => r.slice(1))).toEqual([
      ['Search rated', 'Ana', '4.50 · Missed a lien'],
      ['Typing placed with Ravi', 'Ana', ''],
      ['Typing unassigned', 'Ana', ''],
      ['Order details changed', 'Ana', 'borrower name, loan amount'],
    ])
  })
})

describe('historyFrom on the activity list', () => {
  const at = '2026-08-03T14:00:00Z'
  const line = (over: Partial<WireActivity>): WireActivity => ({
    id: 'a1',
    kind: 'moved',
    from_status_code: 'search',
    to_status_code: 'doc_req',
    reason: 'Deed missing',
    note: null,
    data: {},
    actor_id: 'acc-1',
    actor_name: 'Sathya Moorthy',
    occurred_at: at,
    ...over,
  })

  it('names the actor from the server before the lookup', () => {
    const [row] = historyFrom([line({})], look, () => 'Someone')
    expect(row?.[2]).toBe('Sathya Moorthy')
  })

  it('reads a wait move as one line with who it waits on', () => {
    const rows = historyFrom([line({}), line({ id: 'a2', kind: 'wait_started', data: { waiting_on: 'client' } })], look, () => 'x')
    expect(rows.map((r) => r.slice(1))).toEqual([['Moved to doc_req', 'Sathya Moorthy', 'from search · waits on the client · Deed missing']])
  })

  it('reads a switch between waits as one line', () => {
    const rows = historyFrom(
      [
        line({ from_status_code: 'doc_req', to_status_code: 'hold' }),
        line({ id: 'a2', kind: 'wait_ended', from_status_code: 'doc_req', to_status_code: 'hold' }),
        line({ id: 'a3', kind: 'wait_started', from_status_code: 'doc_req', to_status_code: 'hold' }),
      ],
      look,
      () => 'x',
    )
    expect(rows).toHaveLength(1)
  })

  it('keeps a wait line with no move beside it', () => {
    const rows = historyFrom([line({ kind: 'wait_ended', from_status_code: 'doc_req', to_status_code: 'search', reason: null })], look, () => 'x')
    expect(rows.map((r) => r.slice(1))).toEqual([['Taken off doc_req', 'Sathya Moorthy', 'back to search']])
  })

  it('leaves notes and charges to their own lists', () => {
    const rows = historyFrom([line({ kind: 'note_added' }), line({ kind: 'charge_recorded', data: { amount: '4.50' } })], look, () => 'x')
    expect(rows.map((r) => r[1])).toEqual(['Note added', 'Cost added'])
    expect(rows.every((r) => !r[3].includes('4.50'))).toBe(true)
  })
})

describe('historyFrom with a kind it does not know', () => {
  it('prints a plain line rather than the code', () => {
    const [row] = historyFrom([{ id: 'x', kind: 'something_new', from_status_code: null, to_status_code: null, reason: null, note: null, data: {}, actor_id: null, actor_name: null, occurred_at: '2026-08-03T14:00:00Z' }], look, () => 'system')
    expect(row?.[1]).toBe('Order updated')
  })
})

describe('orderFrom with the list and page fields', () => {
  it('reads the holder, a send back and the charge count', () => {
    const o = orderFrom(wire({ holder_id: 'acc-1', holder_name: 'Uma Sankar', holder_state: 'idle', sent_back: true, charge_count: 2 }), look)
    expect(o.srv).toMatchObject({ holder: { id: 'acc-1', name: 'Uma Sankar', state: 'idle' }, sentBack: true, charges: 2, viewer: null })
  })

  it('reads the viewer block with its refusal sentences', () => {
    const viewer = { targets: [{ code: 'search_qc', kind: 'main' as const, needs_reason: false, needs_rating: true }], may_start: true, may_note: true, may_rate: false, may_add_charge: false, refusals: { rate: 'Nobody can rate this order now.' } }
    const o = orderFrom({ ...wire(), viewer }, look)
    expect(o.srv?.viewer).toEqual({ targets: [{ code: 'search_qc', kind: 'main', needsReason: false, needsRating: true }], mayStart: true, mayNote: true, mayRate: false, mayAddCharge: false, refusals: { rate: 'Nobody can rate this order now.' } })
  })
})

describe('addressOf', () => {
  it('leaves out an absent county without a stray comma', async () => {
    const { addressOf } = await import('@/domain/orders/orders')
    expect(addressOf({ prop: '9 Oak, Austin', co: '', st: 'TX' })).toBe('9 Oak, Austin, TX')
    expect(addressOf({ prop: '9 Oak, Austin', co: 'Travis', st: 'TX' })).toBe('9 Oak, Austin, Travis County, TX')
  })

  it('reads when a stage is being worked and finds that stage', () => {
    const marked = wire({
      stages: [
        { ...PLACED, stage: 'search', status: 'in_progress', started_at: null, working_since: '2026-11-17T05:00:00Z', finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: 'acc-1' },
        { ...PLACED, stage: 'typing', status: 'assigned', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: 'acc-2' },
      ],
    })
    const o = orderFrom(marked, look)
    expect(o.srv?.stages.map((s) => s.workingSince?.toISOString() ?? null)).toEqual(['2026-11-17T05:00:00.000Z', null])
    expect(workingStage(o)?.stage).toBe('search')
    expect(workingStage(orderFrom(wire(), look))).toBeNull()
  })

  it('names each stage holder from the order, and leaves an unheld stage unnamed', () => {
    const named = wire({
      stages: [
        { ...PLACED, stage: 'search', status: 'assigned', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: 'acc-1', assignee_name: 'Uma Sankar' },
        { ...PLACED, stage: 'typing', status: 'unplaced', started_at: null, working_since: null, finished_at: null, finished_by_id: null, checkpoint_at: null, assignee_id: null },
      ],
    })
    expect(orderFrom(named, look).srv?.stages.map((s) => s.assigneeName)).toEqual(['Uma Sankar', null])
  })
})
