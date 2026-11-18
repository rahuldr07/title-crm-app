import type { Order, OrderStatus, ServerOrder, ServerStage } from '@/data/types'
import { statusKey } from '@/domain/clients/clients.map'
import type { WireEvent, WireOrder, WireStage } from './orders.api'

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

const STAGE_NAME: Record<string, string> = {
  search: 'Search',
  search_qc: 'Search QC',
  typing: 'Typing',
  typing_qc: 'Typing QC',
  rts: 'RTS',
}

export const stageLabel = (code: string): string => STAGE_NAME[code] ?? code

const SENT = 'sent'

function stageFrom(w: WireStage): ServerStage {
  const status = w.status === 'assigned' || w.status === 'in_progress' || w.status === 'finished' ? w.status : 'unplaced'
  return {
    stage: w.stage,
    name: stageLabel(w.stage),
    status,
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

export function orderFrom(w: WireOrder, look: Lookups): Order {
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

export function historyFrom(
  events: readonly WireEvent[],
  look: Pick<Lookups, 'statuses'>,
  who: (id: string | null) => string,
): HistoryLine[] {
  const name = (code: string | null): string => (code ? look.statuses(statusKey(code)) : '—')
  return events.map((e): HistoryLine => {
    const by = who(e.actor_id)
    const at = etWall(e.occurred_at)
    if (e.kind === 'created') return [at, 'Order received', by, `Starts in ${name(e.to_status_code)}`]
    if (e.kind === 'moved')
      return [at, `Moved to ${name(e.to_status_code)}`, by, joined([`from ${name(e.from_status_code)}`, e.reason, e.note])]
    if (e.kind === 'cancelled') return [at, 'Order cancelled', by, joined([e.reason, e.note])]
    if (e.kind === 'reopened')
      return [at, `Reopened into ${name(e.to_status_code)}`, by, joined([e.reason, e.note])]
    const stage = stageLabel(text(e.data.stage) ?? '')
    if (e.kind === 'rated') return [at, `${stage} rated`, by, joined([text(e.data.overall), e.note])]
    if (e.kind === 'placed')
      return [at, e.data.to ? `${stage} placed with ${who(text(e.data.to))}` : `${stage} unassigned`, by, joined([e.reason, e.note])]
    if (e.kind === 'changed') {
      const fields = Array.isArray(e.data.fields) ? e.data.fields.filter((f): f is string => typeof f === 'string') : []
      return [at, 'Order details changed', by, fields.map((f) => f.replaceAll('_', ' ')).join(', ')]
    }
    return [at, e.kind, by, joined([e.reason, e.note])]
  })
}
