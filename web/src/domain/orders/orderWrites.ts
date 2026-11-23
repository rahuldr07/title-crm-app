import { stageName } from '@/domain/company/naming'
import { DOC_REQ, STAGE_STATUS, curIdx, curStageOf, isHeld, slaRuleFor, slaText } from '@/domain/assignment/sla'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { now } from '@/shared/lib/clock'
import { fmtUsDate } from '@/shared/lib/format'
import { personById, whoName } from '@/domain/people/roster'
import { statusName } from '@/domain/company/statuses'
import { ASSIGN_STAGES, PAIRS } from '@/data/org'
import { can, refusal } from '@/domain/auth/permissions'
import type { Assignments, OrderStatus } from '@/data/types'
import { change, docsOf, mayOpenOrder, logged, orderAsEdited, orderById, type OrderActor, type OrderDoc, type OrderEdits } from './orders'
import { sendingRefusal } from './ratings'
import { finishDocReq, heldFrom } from './heldWrites'
import { billedRefusal } from './billedLock'
import { dayLoadOf } from './dayLoad'
import { targetRuleOn } from '@/domain/assignment/rules'
import { statusRefusal } from './statusMoves'
import { chargeRefusal } from './chargeRule'

const FIELD: Record<keyof OrderEdits, string> = {
  pr: 'Product',
  stt: 'Stage',
  bw: 'Borrower',
  ef: 'Effective date',
  oe: 'Prior effective date',
  pi: 'Parcel ID',
  la: 'Loan amount',
  ad: 'Property address',
  nr: 'Names run',
  vs: 'Vesting',
  ld: 'Legal description',
}

const HEADER: readonly (keyof OrderEdits)[] = ['pr', 'bw', 'ad', 'la']

const EVERY = 'someone who sees every order'

const ON_SERVER = (doing: string) => `This order is on the server, which does not hold ${doing} yet, so it cannot be changed here.`

export function stageWorkRefusal(actor: OrderActor, id: string, doing: string): string | null {
  const base = orderById(id)
  if (!base) return 'That order is not here.'
  if (base.srv) return ON_SERVER(doing)
  if (can(actor, 'all')) return null
  const o = orderAsEdited(base)
  if (!mayOpenOrder(actor, o)) return `${id} is not assigned to you, so it is not yours to change. Someone who sees every order can.`
  const cur = o.done ? null : curStageOf(o)
  if (cur && o.a[cur] === actor.id) return null
  if (o.stt === 'docreq' && o.a[DOC_REQ] === actor.id) return null
  if (!cur) return `${id} has been sent, so ${doing} is closed to the people who worked it; ${EVERY} still can.`
  const holder = o.a[cur]
  return `${id} is on ${stageName(cur)}${holder ? `, which is ${whoName(holder)}’s` : ', which nobody holds yet'}, so ${doing} is for whoever holds that stage while the order is there. You can again when it reaches a stage you hold; ${EVERY} can at any time.`
}

const headerRefusal = (actor: OrderActor): string | null =>
  refusal(actor, 'all', 'Changing an order’s product, borrower, property address or loan amount')

const serverRefusal = (id: string, doing: string): string | null => (orderById(id)?.srv ? ON_SERVER(doing) : null)

export const FINDINGS_WORK = 'editing what the search found'

export function fieldRefusal(actor: OrderActor, id: string, key: keyof OrderEdits): string | null {
  const onServer = serverRefusal(id, 'these fields')
  if (onServer) return onServer
  if (HEADER.includes(key)) return headerRefusal(actor) ?? (key === 'pr' ? billedRefusal(id) : null)
  if (key === 'stt') return stageWorkRefusal(actor, id, 'moving its status')
  return stageWorkRefusal(actor, id, FINDINGS_WORK)
}

function selfReviewAt(assign: Readonly<Record<string, string | null | undefined>>, stage: string, personId: string): string | null {
  return wouldSelfReview(assign, stage, personId) ?? Object.entries(PAIRS).find(([qc, work]) => work === stage && assign[qc] === personId)?.[0] ?? null
}

const selfReviewRefusal = (stage: string, personId: string, paired: string) =>
  `${whoName(personId)} is on ${stageName(paired)}, so giving them ${stageName(stage)} as well would have them check their own work.`

const DOC_WORK = 'adding or editing its documents'

export function addDoc(actor: OrderActor, id: string): string | null {
  const refused = stageWorkRefusal(actor, id, DOC_WORK)
  if (refused) return refused
  change(id, (w) => {
    const docs = w.docs ?? docsOf(id)
    return {
      ...w,
      docs: [
        ...docs,
        { id: `d${docs.length + 1}`, kind: '', recorded: '', bookPage: '', instrument: '', image: false, extraction: 'none' },
      ],
    }
  })
  return null
}

export function setDoc<K extends keyof OrderDoc>(
  actor: OrderActor,
  id: string,
  docId: string,
  key: K,
  value: OrderDoc[K],
): string | null {
  const refused = stageWorkRefusal(actor, id, DOC_WORK)
  if (refused) return refused
  change(id, (w) => ({
    ...w,
    docs: (w.docs ?? docsOf(id)).map((d) => (d.id === docId ? { ...d, [key]: value } : d)),
  }))
  return null
}

function productDetail(id: string, pr: string): string {
  const base = orderById(id)
  if (!base) return pr
  const was = orderAsEdited(base)
  const rule = slaRuleFor(was.cl, pr)
  return `${was.pr} → ${pr} · ${slaText(rule, new Date(was.recv.getTime() + rule.h * 36e5), 'due ')}`
}

const fieldDetail = (id: string, key: keyof OrderEdits, value: unknown): string =>
  key === 'la'
    ? ''
    : key === 'stt'
      ? statusName(String(value))
      : key === 'pr'
        ? productDetail(id, String(value))
        : key === 'ef' || key === 'oe'
          ? fmtUsDate(String(value ?? ''))
          : String(value ?? '')

const TYPED: readonly (keyof OrderEdits)[] = ['bw', 'ef', 'oe', 'pi', 'la', 'ad', 'nr', 'vs', 'ld']

export function setOrderField<K extends keyof OrderEdits>(
  actor: OrderActor,
  id: string,
  key: K,
  value: OrderEdits[K],
  reason?: string,
): string | null {
  const refused = key === 'stt' ? (serverRefusal(id, 'stage moves') ?? statusRefusal(actor, id, String(value), reason)) : fieldRefusal(actor, id, key)
  if (refused) return refused
  const detail = [fieldDetail(id, key, value), reason?.trim()].filter(Boolean).join(' · ')
  const was = key === 'stt' ? heldFrom(id, value) : undefined
  change(id, (w) => ({
    ...w,
    edits: { ...w.edits, [key]: value },
    events: logged(w, { by: actor.n, what: `${FIELD[key]} edited`, detail }, TYPED.includes(key)),
    ...(key === 'stt' && value === 'sent' ? { sentAt: now() } : {}),
    ...(key === 'stt' ? { was } : {}),
  }))
  return null
}

export function targetBreach(id: string, stage: string, personId: string): string | null {
  if (!targetRuleOn()) return null
  const person = personById(personId)
  const base = orderById(id)
  if (!person || (base && orderAsEdited(base).a[stage] === personId)) return null
  const { load } = dayLoadOf(person)
  if (load < person.cap) return null
  return `${person.n} is at ${load} of a ${person.cap} target today, so giving them ${id} as well puts them over it. The engine stops at the target, which is why it left this stage for a person; confirm to give it to them anyway, or pick someone with room.`
}

const assignRefusal = (actor: OrderActor, id: string): string | null =>
  refusal(actor, 'assign', 'Assigning work') ?? serverRefusal(id, 'stage owners')

export function setAssignee(
  actor: OrderActor,
  id: string,
  stage: string,
  personId: string | null,
  { overTarget = false, reason }: { overTarget?: boolean; reason?: string } = {},
): string | null {
  const refused = assignRefusal(actor, id)
  if (refused) return refused
  const base = orderById(id)
  const current = base ? orderAsEdited(base).a : {}
  const paired = personId ? selfReviewAt(current, stage, personId) : null
  if (personId && paired) return selfReviewRefusal(stage, personId, paired)
  const over = personId && !overTarget ? targetBreach(id, stage, personId) : null
  if (over) return over
  const by = actor.n
  change(id, (w) => ({
    ...w,
    assign: { ...(w.assign ?? base?.a ?? {}), [stage]: personId },
    events: logged(w, {
      by,
      what: personId ? `Assigned · ${stageName(stage)}` : `Unassigned · ${stageName(stage)}`,
      detail: personId ? (reason ? `${whoName(personId)} · ${reason}` : whoName(personId)) : '',
    }),
  }))
  return null
}

export function undoAssignment(
  actor: OrderActor,
  id: string,
  stage: string,
  placed: string,
  before: string | null,
): string | null {
  const base = orderById(id)
  const holder = base ? orderAsEdited(base).a[stage] : null
  if (holder !== placed) return holder ? `Already reassigned to ${whoName(holder)}, so there is nothing to undo.` : 'That stage was already cleared, so there is nothing to undo.'
  return setAssignee(actor, id, stage, before, { overTarget: true })
}

export interface Breach {
  stage: string
  personId: string
  load: number
  cap: number
}

export function targetBreaches(id: string, next: Assignments): Breach[] {
  if (!targetRuleOn()) return []
  const base = orderById(id)
  const held = base ? orderAsEdited(base).a : {}
  const extra: Record<string, number> = {}
  const out: Breach[] = []
  for (const [stage, personId] of Object.entries(next)) {
    const person = personId && held[stage] !== personId ? personById(personId) : null
    if (!person) continue
    const load = dayLoadOf(person).load + (extra[person.id] ?? 0)
    if (load >= person.cap) out.push({ stage, personId: person.id, load, cap: person.cap })
    extra[person.id] = (extra[person.id] ?? 0) + 1
  }
  return out
}

const breachText = (id: string, breaches: readonly Breach[]): string =>
  `${breaches.map((b) => `${whoName(b.personId)} is at ${b.load} of a ${b.cap} target today`).join(', ')}, so this plan puts ${breaches.length === 1 ? 'them' : 'them all'} over it on ${id}. Confirm with a reason to go past the target, or assign those stages by hand to someone with room.`

export function setAssignments(
  actor: OrderActor,
  id: string,
  next: Assignments,
  { overTarget = false, reason }: { overTarget?: boolean; reason?: string } = {},
): string | null {
  const refused = refusal(actor, 'assign', 'Assigning work') ?? serverRefusal(id, 'stage owners')
  if (refused) return refused
  for (const [stage, personId] of Object.entries(next)) {
    const paired = personId ? selfReviewAt({ ...next, [stage]: null }, stage, personId) : null
    if (personId && paired) return selfReviewRefusal(stage, personId, paired)
  }
  const over = overTarget ? [] : targetBreaches(id, next)
  if (over.length) return breachText(id, over)
  const n = Object.values(next).filter(Boolean).length
  const detail = `${n} stage${n === 1 ? '' : 's'}`
  change(id, (w) => ({
    ...w,
    assign: next,
    events: logged(w, { by: actor.n, what: 'Assigned by the rules', detail: reason ? `${detail} · past the target: ${reason}` : detail }),
  }))
  return null
}

export function addCost(actor: OrderActor, id: string, what: string, amt: number): string | null {
  const refused = serverRefusal(id, 'costs') ?? chargeRefusal({ pricing: can(actor, 'pricing'), moves: can(actor, 'all'), holds: stageWorkRefusal(actor, id, 'adding a charge') === null })
  if (refused) return refused
  const by = actor.n
  change(id, (w) => ({
    ...w,
    costs: [...w.costs, { id: `C${w.costs.length + 1}`, what, amt, by, at: now() }],
    events: logged(w, { by, what: 'Cost added', detail: what }),
  }))
  return null
}

export const NOTE_WORK = 'adding a note'

export function addNote(actor: OrderActor, id: string, text: string, defect = false): string | null {
  const refused = stageWorkRefusal(actor, id, NOTE_WORK)
  if (refused) return refused
  const by = actor.n
  change(id, (w) => ({
    ...w,
    notes: [{ id: `N${w.notes.length + 1}`, at: now(), by, text, defect }, ...w.notes],
    events: logged(w, { by, what: defect ? 'Defect recorded' : 'Note added', detail: text }),
  }))
  return null
}

const SERVER_FINISH = 'This order is on the server. Move it from the status control on the order, because stages are not finished here.'

export type Finish = { done: true; from: string; to: string } | { done: false; why: string }

export function finishStage(actor: OrderActor, id: string, note = ''): Finish {
  const base = orderById(id)
  if (!base) return { done: false, why: 'That order is not here.' }
  if (base.srv) return { done: false, why: SERVER_FINISH }
  const o = orderAsEdited(base)
  if (o.stt === 'docreq') return finishDocReq(actor, o)
  const i = curIdx(o)
  if (i >= ASSIGN_STAGES.length) return { done: false, why: o.stt === 'canc' ? `${o.id} has been cancelled.` : `${o.id} has already been sent.` }
  const from = ASSIGN_STAGES[i]
  if (from && o.a[from] !== actor.id && !can(actor, 'assign')) {
    return {
      done: false,
      why: o.a[from]
        ? `${stageName(from)} on ${o.id} is ${whoName(o.a[from])}’s to finish. Someone who assigns work can finish it for them.`
        : `${stageName(from)} on ${o.id} has nobody on it yet. Someone who assigns work can give it to someone or finish it.`,
    }
  }
  const by = actor.n
  if (!from || STAGE_STATUS[from] !== o.stt) {
    return {
      done: false,
      why: isHeld(o.stt)
        ? `${o.id} is on ${statusName(o.stt)}, so ${stageName(from ?? '')} waits until ${EVERY} takes it off ${statusName(o.stt)}.`
        : `${o.id} is on ${statusName(o.stt)}, which is cleared on the order rather than finished here.`,
    }
  }
  const next = ASSIGN_STAGES[i + 1]
  const unrated = next ? null : sendingRefusal(id)
  if (unrated) return { done: false, why: unrated }
  const to: OrderStatus = next ? (STAGE_STATUS[next] ?? 'sent') : 'sent'
  const owner = next ? o.a[next] : null
  const said = note.trim()
  change(id, (w) => ({
    ...w,
    edits: { ...w.edits, stt: to },
    ...(to === 'sent' ? { sentAt: now() } : {}),
    ...(said ? { notes: [{ id: `N${w.notes.length + 1}`, at: now(), by, text: said }, ...w.notes] } : {}),
    events: logged(w, {
      by,
      what: `${stageName(from)} finished`,
      stage: from,
      detail: next ? `Handed to ${stageName(next)}${owner ? ` — ${whoName(owner)}` : ', which has nobody on it'}` : 'Sent to the client',
    }),
  }))
  return { done: true, from, to: next ?? 'Sent' }
}
