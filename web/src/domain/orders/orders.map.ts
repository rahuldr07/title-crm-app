import type { Order, OrderStatus, ServerOrder, ServerStage, ServerViewer } from '@/data/types'
import { statusKey } from '@/domain/clients/clients.map'
import type { WireActivity, WireOrder, WireViewer } from './orders.api'
import { stageLabel } from './stageLabel'

export interface Lookups {
  clients: ReadonlyMap<string, string>
  products: ReadonlyMap<string, string>
  counties: ReadonlyMap<string, string>
  statuses: (key: string) => string
}

const ZONE = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric',
})

export function etWall(instant: string): Date {
  const at = Object.fromEntries(ZONE.formatToParts(new Date(instant)).map((p) => [p.type, p.value]))
  return new Date(Number(at.year), Number(at.month) - 1, Number(at.day), Number(at.hour), Number(at.minute), Number(at.second))
}

const IST = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  month: '2-digit',
  day: '2-digit',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
})

export function istText(instant: string): string {
  const at = Object.fromEntries(IST.formatToParts(new Date(instant)).map((p) => [p.type, p.value]))
  return `${at.month}/${at.day}/${at.year} ${at.hour}:${at.minute} ${at.dayPeriod}`
}

const SENT = 'sent'

function stageFrom(w: WireOrder['stages'][number]): ServerStage {
  return {
    stage: w.stage,
    name: stageLabel(w.stage),
    status: w.status,
    checkpoint: w.checkpoint_at ? etWall(w.checkpoint_at) : null,
    finished: w.finished_at ? etWall(w.finished_at) : null,
    finishedBy: w.finished_by_id,
    assignee: w.assignee_id,
    assigneeName: w.assignee_name ?? null,
    workingSince: w.working_since ? new Date(w.working_since) : null,
  }
}

export const workingStage = (o: Order): ServerStage | null => o.srv?.stages.find((s) => s.workingSince !== null) ?? null

const statusAsKey = (code: string): OrderStatus => statusKey(code) as OrderStatus

export const viewerFrom = (v: WireViewer): ServerViewer => ({
  targets: v.targets.map((t) => ({ code: t.code, kind: t.kind, needsReason: t.needs_reason, needsRating: t.needs_rating })),
  mayStart: v.may_start,
  mayNote: v.may_note,
  mayRate: v.may_rate,
  mayAddCharge: v.may_add_charge,
  refusals: v.refusals,
})

export function orderFrom(w: WireOrder & { viewer?: WireViewer | null | undefined }, look: Lookups): Order {
  const key = statusAsKey(w.status)
  const srv: ServerOrder = {
    uuid: w.id,
    version: w.lock_version,
    code: w.status,
    resume: w.resume_status,
    standing: w.standing,
    slaStanding: w.sla_standing,
    tier: w.tier,
    promiseHours: w.promise_hours,
    turnaroundHours: w.turnaround_hours,
    clientId: w.client_id,
    productId: w.product_id,
    feeText: w.fee,
    dueIso: w.due_at,
    pausedIso: w.paused_at,
    stages: w.stages.map(stageFrom),
    cancelReason: w.cancel_reason,
    cancelNote: w.cancel_note,
    reopenReason: w.reopen_reason,
    reopenNote: w.reopen_note,
    waiting: w.waiting ? { reason: w.waiting.reason, by: w.waiting.set_by_name, at: etWall(w.waiting.started_at) } : null,
    holder: w.holder_id ? { id: w.holder_id, name: w.holder_name ?? null, state: w.holder_state ?? null } : null,
    sentBack: w.sent_back,
    giveOut: !!w.give_out_pending,
    charges: w.charge_count,
    viewer: w.viewer ? viewerFrom(w.viewer) : null,
  }
  const order: Order = {
    id: w.number,
    cl: look.clients.get(w.client_id) ?? w.client_name,
    pr: look.products.get(w.product_id) ?? w.product_code,
    stt: key,
    st: w.property_state,
    co: w.county_id ? (look.counties.get(w.county_id) ?? '') : '',
    prop: `${w.property_street}, ${w.property_city}`,
    a: Object.fromEntries(w.stages.flatMap((s) => (s.assignee_id ? [[stageLabel(s.stage), s.assignee_id]] : []))),
    due: etWall(w.due_at),
    recv: etWall(w.received_at),
    fee: w.fee === null ? 0 : Number(w.fee),
    age: '',
    done: w.status === SENT || w.standing === 'canceled',
    srv,
  }
  if (w.delivered_at) order.sentAt = etWall(w.delivered_at)
  if (w.paused_at) order.flag = `The clock stopped in ${look.statuses(key)}.`
  if (w.client_file_number) order.ref = w.client_file_number
  return order
}

export type HistoryLine = [Date, string, string, string]

const text = (v: unknown): string | null => (typeof v === 'string' ? v : null)

const joined = (parts: readonly (string | null)[]): string => parts.filter((p): p is string => !!p).join(' · ')

export const fieldsOf = (e: WireActivity): string[] => (Array.isArray(e.data.fields) ? e.data.fields.filter((f): f is string => typeof f === 'string') : [])

export const fieldWords = (fields: readonly string[]): string => fields.map((f) => f.replaceAll('_', ' ')).join(', ')

const WAITS_ON: Record<string, string> = { client: 'waits on the client', county: 'waits on the county', lead: 'waits on a lead' }

const WAIT_KINDS = new Set(['wait_started', 'wait_ended'])

function withWaits(activity: readonly WireActivity[]): { e: WireActivity; on: string | null }[] {
  const moved = new Set(activity.filter((e) => e.kind === 'moved').map((e) => e.occurred_at))
  const on = new Map(activity.flatMap((e) => (e.kind === 'wait_started' ? [[e.occurred_at, text(e.data.waiting_on)] as const] : [])))
  return activity.filter((e) => !(WAIT_KINDS.has(e.kind) && moved.has(e.occurred_at))).map((e) => ({ e, on: e.kind === 'moved' ? (on.get(e.occurred_at) ?? null) : null }))
}

export function historyFrom(activity: readonly WireActivity[], look: Pick<Lookups, 'statuses'>, who: (id: string | null) => string): HistoryLine[] {
  const name = (code: string | null): string => (code ? look.statuses(statusKey(code)) : '—')
  return withWaits(activity).map(({ e, on }): HistoryLine => {
    const by = e.actor_name ?? who(e.actor_id)
    const at = etWall(e.occurred_at)
    const waitsOn = on ? (WAITS_ON[on] ?? null) : null
    if (e.kind === 'created' && e.data.from_intake && !e.actor_id) return [at, 'Created automatically from mail', by, `Starts in ${name(e.to_status_code)}`]
    if (e.kind === 'created') return [at, 'Order received', by, `Starts in ${name(e.to_status_code)}`]
    if (e.kind === 'moved') return [at, `Moved to ${name(e.to_status_code)}`, by, joined([`from ${name(e.from_status_code)}`, waitsOn, e.reason, e.note])]
    if (e.kind === 'wait_started') return [at, `Moved to ${name(e.to_status_code)}`, by, joined([`from ${name(e.from_status_code)}`, WAITS_ON[text(e.data.waiting_on) ?? ''] ?? null, e.reason])]
    if (e.kind === 'wait_ended') return [at, `Taken off ${name(e.from_status_code)}`, by, joined([e.to_status_code ? `back to ${name(e.to_status_code)}` : null, e.note])]
    if (e.kind === 'note_added') return [at, 'Note added', by, '']
    if (e.kind === 'charge_recorded') return [at, 'Cost added', by, '']
    if (e.kind === 'charge_removed') return [at, 'Charge removed', by, text(e.data.description) ?? '']
    if (e.kind === 'cancelled') return [at, 'Order cancelled', by, joined([e.reason, e.note])]
    if (e.kind === 'reopened') return [at, `Reopened into ${name(e.to_status_code)}`, by, joined([e.reason, e.note])]
    const stage = stageLabel(text(e.data.stage) ?? '')
    if (e.kind === 'rated') return [at, `${stage} rated`, by, joined([text(e.data.overall), e.note])]
    if (e.kind === 'placed')
      return [at, e.data.to ? `${stage} placed with ${who(text(e.data.to))}` : `${stage} unassigned`, by, joined([e.reason, e.note])]
    if (e.kind === 'work_started' || e.kind === 'work_stopped') return [at, `${stage} ${e.kind === 'work_started' ? 'started' : 'paused'}`, by, '']
    if (e.kind === 'changed') return e.data.from_intake ? [at, `Updated from the client's revised order: ${fieldWords(fieldsOf(e))}.`, by, ''] : [at, 'Order details changed', by, fieldWords(fieldsOf(e))]
    return [at, 'Order updated', by, joined([e.reason, e.note])]
  })
}
