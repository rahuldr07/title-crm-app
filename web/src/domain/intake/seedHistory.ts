import type { DraftDecision } from '@/domain/orders/intakeMail'
import type { DraftChange, IntakeEvent, WireDraft } from './intake.api'
import { seedDrafts } from './seedDrafts'
import { isProblem } from './takeIn'

type Step = IntakeEvent['step']
type Result = IntakeEvent['result']

const at = (d: WireDraft, seconds: number): string => new Date(Date.parse(d.message.received_at) + seconds * 1000).toISOString()

const event = (when: string, step: Step, result: Result = 'done', detail: Record<string, unknown> = {}, by: string | null = null): IntakeEvent => ({ at: when, step, result, detail, by })

const FAILED = 'APITimeoutError'

const checked = (d: WireDraft, when: string): IntakeEvent => {
  const problems = Object.entries(d.readings).filter(([, r]) => isProblem(r.state)).map(([n]) => n)
  const open = problems.length > 0 || d.missing.length > 0 || !!d.duplicate_of_order_number || d.kind !== 'new_order'
  return event(when, 'checked', 'done', { status: open ? 'needs_review' : 'ready', missing: d.missing, problems, duplicate_of: d.duplicate_of_order_number, ...(d.kind === 'new_order' ? {} : { kind: d.kind }) })
}

function opening(d: WireDraft): IntakeEvent[] {
  const files = d.message.attachments.length
  const received = event(at(d, 0), 'received', d.problem === 'too_large' ? 'failed' : 'done', d.problem === 'too_large' ? { reason: 'too_large', bytes: 31_457_280 } : { attachments: files, dropped: d.message.attachments_dropped })
  if (d.problem) return [received]
  const claude = d.kind === 'question'
    ? event(at(d, 6), 'read_with_claude', 'done', { fields: 0, orders: 0, kind: d.kind })
    : Object.values(d.readings).some((r) => r.by === 'claude')
      ? event(at(d, 6), 'read_with_claude', 'done', { fields: Object.values(d.readings).filter((r) => r.by === 'claude').length, ...(d.orders_in_mail > 1 ? { orders: d.orders_in_mail } : {}) })
      : d.id === 'seed-bw-11852'
        ? event(at(d, 6), 'read_with_claude', 'failed', { error: FAILED })
        : event(at(d, 6), 'read_with_claude', 'skipped', { reason: 'no key' })
  return [
    received,
    event(at(d, 2), 'read_email', 'done', { fields: ['client_id', 'property_street', 'property_city', 'property_state'].filter((n) => !d.missing.includes(n) && d.readings[n]).length }),
    ...(files ? [event(at(d, 4), 'read_files', 'done', { files, pages: files * 2, states: {} })] : []),
    claude,
    checked(d, at(d, 8)),
  ]
}

const fieldsOf = (c: DraftChange): string[] => [...Object.keys(c).filter((k) => k !== 'confirm' && k !== 'leave_for_searcher'), ...(c.confirm ?? []), ...(c.leave_for_searcher ?? [])]

function decisions(d: WireDraft, how: DraftDecision, by: string): IntakeEvent[] {
  const edits = (how.changes ?? []).map((c, i) => event(at(d, 20 + i), 'changed', 'done', { fields: fieldsOf(c) }, by))
  const again = how.retried ? [event(how.retried, 'retried', 'done', {}, by), event(how.retried, 'read_with_claude', 'skipped', { reason: 'no key' }), checked(d, how.retried)] : []
  const closing = how.order
    ? [event(at(d, 40), 'order_created', 'done', { order_number: how.order, applied: !!how.applied }, by)]
    : how.dismissed
      ? [event(at(d, 40), 'dismissed', 'done', { reason: how.dismissed }, by)]
      : []
  return [...edits, ...again, ...closing]
}

export function seedHistory(id: string, how: DraftDecision | string | undefined, by: string, now: Date): IntakeEvent[] {
  const base = seedDrafts(now).find((d) => d.id === id)
  if (!base) return []
  const kept = how && typeof how !== 'string' ? how : {}
  const claimed = base.status === 'created' && base.order_number ? [event(at(base, 40), 'order_created', 'done', { order_number: base.order_number, applied: base.applied }, by)] : []
  return [...opening(base), ...claimed, ...decisions(base, kept, by)].sort((a, b) => a.at.localeCompare(b.at))
}
