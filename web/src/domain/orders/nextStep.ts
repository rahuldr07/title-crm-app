import type { Order, ServerStage, ServerViewer } from '@/data/types'
import { TZ, fmtDT, iso, pad, spanText } from '@/shared/lib/format'
import { istClock, istDay, zoneLabel, zoneOffset } from '@/shared/lib/ist'
import { rateChance } from '@/domain/quality/quality.map'
import { SCALE, type StageCode as Stage, type WaitGrid } from '@/data/workflow'
import { currentWorkflow, waitsAt, type WaitingStatus } from '@/domain/company/workflow'
import { stageOfStatus, workChoice } from './orderMoves'

type StepKind = 'work' | 'rate' | 'deliver' | 'lead' | 'waiting' | 'view' | 'sent' | 'cancelled'
type StepAction = {
  key: 'start' | 'pause' | 'finish' | 'rate-pass' | 'send-back' | 'wait' | 'resume' | 'upload' | 'mark-sent' | 'move-on' | 'move-to' | 'assign' | 'reopen'
  label: string
  why: string | null
  primary?: true
  codes?: readonly string[]
}
export type NextStep = { kind: StepKind; stage: Stage | null; title: string; line: string; actions: StepAction[] }
export type Viewer = { id: string; caps: ReadonlySet<string> }
export type StepContext = {
  names?: ReadonlyMap<string, string>
  waits?: WaitGrid
  statuses?: readonly WaitingStatus[]
  works?: ReadonlySet<string>
  scale?: readonly string[]
  ratingRequired?: boolean
  rated?: Partial<Record<'search' | 'typing', { score: number; by: string }>>
  deliveredBy?: string
  cancelledBy?: string
  rateOpensQc?: boolean
  docReqBy?: string | null
  seed?: boolean
  ref?: Date
}

const STAGES: readonly Stage[] = ['search', 'search_qc', 'typing', 'typing_qc', 'rts']
const FLOW: readonly string[] = [...STAGES, 'upload', 'sent']
const ELSEWHERE = 'You cannot move this order there from here.'
const UNRATED = 'This stage needs its rating before the order moves on, so rate it first.'
const TITLE: Record<Stage, string> = { search: 'Search', search_qc: 'Search QC', typing: 'Typing', typing_qc: 'Typing QC', rts: 'RTS' }
const CHECKS: Partial<Record<Stage, 'search' | 'typing'>> = { search_qc: 'search', typing_qc: 'typing' }
const NEW_YORK = 'America/New_York'

const stageOf = (code: string): Stage | null => STAGES.find((s) => s === stageOfStatus(code)) ?? null
const nextOf = (stage: Stage): Stage | null => STAGES[STAGES.indexOf(stage) + 1] ?? null
const rowOf = (o: Order, stage: Stage): ServerStage | undefined => o.srv?.stages.find((s) => s.stage === stage)
const act = (key: StepAction['key'], label: string, why: string | null = null, primary = false): StepAction => ({
  key,
  label,
  why,
  ...(primary ? { primary: true as const } : {}),
})

const waitAct = (label: string, codes: readonly string[]): StepAction => ({ ...act('wait', label), codes })

const statusesOf = (ctx: StepContext): readonly WaitingStatus[] => ctx.statuses ?? currentWorkflow().statuses

const seen = (o: Order): ServerViewer | null => o.srv?.viewer ?? null
const onward = (code: string): string => FLOW[FLOW.indexOf(code) + 1] ?? ''
const offered = (sv: ServerViewer, code: string): boolean => sv.targets.some((t) => t.code === code)

function moveWhy(o: Order, to: string, rating = false): string | null {
  const sv = seen(o)
  const target = sv?.targets.find((t) => t.code === to)
  if (!sv) return null
  if (!target) return sv.refusals.move ?? ELSEWHERE
  return target.needsRating && !rating ? UNRATED : null
}

function startWhy(o: Order, local: string | null): string | null {
  const sv = seen(o)
  return !sv ? local : sv.mayStart ? null : (sv.refusals.start ?? local)
}

function waitCodes(o: Order, stage: Stage, v: Viewer, ctx: StepContext, holds: boolean): string[] {
  const sv = seen(o)
  if (!sv) return waitsAt({ statuses: statusesOf(ctx), waits: ctx.waits ?? {} }, stage, { holds, works: !!ctx.works?.has(stage), lead: v.caps.has('orders.move') })
  const codes = sv.targets.filter((t) => t.kind === 'exception').map((t) => t.code)
  const known = statusesOf(ctx).map((s) => s.code)
  return [...known.filter((c) => codes.includes(c)), ...codes.filter((c) => !known.includes(c))]
}

const waitOffer = (o: Order, stage: Stage, v: Viewer, ctx: StepContext, holds: boolean): StepAction[] => {
  const codes = waitCodes(o, stage, v, ctx, holds)
  return codes.length ? [waitAct('Move to waiting', codes)] : []
}

const nameOf = (ctx: StepContext, id: string | null | undefined, row?: ServerStage): string | null =>
  (id ? ctx.names?.get(id) : null) ?? row?.assigneeName ?? null

const workedStages = (o: Order): ('search' | 'typing')[] =>
  (['search', 'typing'] as const).filter((s) => rowOf(o, s)?.status === 'finished')

function ratingLine(o: Order, ctx: StepContext): string {
  return workedStages(o)
    .map((s) => {
      const r = ctx.rated?.[s]
      const word = r ? (ctx.scale ?? SCALE)[r.score - 1] : undefined
      return r ? `${TITLE[s]} rated ${r.score}${word ? ` (${word})` : ''} by ${r.by}` : `${TITLE[s]} is not rated yet`
    })
    .join(' · ')
}

function unratedWhy(o: Order, ctx: StepContext, only?: readonly ('search' | 'typing')[]): string | null {
  if (!ctx.ratingRequired) return null
  const left = (only ?? workedStages(o)).filter((s) => !ctx.rated?.[s])
  if (!left.length) return null
  return `${left.map((s) => TITLE[s]).join(' and ')} ${left.length === 1 ? 'has' : 'have'} no rating yet, and ratings are required before an order is sent.`
}

export function checkpointInstant(wall: Date): Date {
  const day = iso(wall)
  const hhmm = `${pad(wall.getHours())}:${pad(wall.getMinutes())}`
  return new Date(`${day}T${hhmm}:00${zoneOffset(day, hhmm, NEW_YORK)}`)
}

export function checkpointClock(wall: Date | null | undefined): string {
  return wall ? `${istClock(checkpointInstant(wall))} ${zoneLabel()}` : ''
}

const DAY_MS = 86400000

export function checkpointWhen(wall: Date, ref: Date): { text: string; late: boolean; left: string } {
  const at = checkpointInstant(wall)
  const days = Math.round((Date.parse(istDay(at)) - Date.parse(istDay(ref))) / DAY_MS)
  const day = days === 0 ? '' : days === -1 ? ' yesterday' : days === 1 ? ' tomorrow' : ` ${istDay(at).slice(5).replace('-', '/')}`
  const gap = at.getTime() - ref.getTime()
  const late = gap < 0
  const m = Math.floor(Math.abs(gap) / 60000)
  const span = m < 60 ? `${m}m` : `${Math.floor(m / 60)}h`
  return { text: `${checkpointClock(wall)}${day}`, late, left: late ? `${span} ago` : `in ${span}` }
}

const checkpointLine = (row: ServerStage | undefined, ctx: StepContext, who: string): string => {
  if (!row?.checkpoint || !ctx.ref) return row?.checkpoint ? `${who} is due ${checkpointClock(row.checkpoint)}` : ''
  const w = checkpointWhen(row.checkpoint, ctx.ref)
  return `${who} ${w.late ? 'was' : 'is'} due ${w.left} (${w.text})`
}

const workingLine = (since: Date): string => `Working since ${istClock(since)} ${zoneLabel()}`

const joinLine = (...parts: string[]): string => parts.filter(Boolean).join(' · ')

function workActions(o: Order, stage: Stage, v: Viewer, ctx: StepContext, nextTitle: string): StepAction[] {
  const choice = workChoice(o, stage, v.id)
  const working = !!choice.since
  const finish = act('finish', `Finish & pass on to ${nextTitle}`, moveWhy(o, onward(stage)), working)
  return [
    ...(working ? [finish, act('pause', 'Pause')] : [act('start', 'Start work', startWhy(o, choice.why), true), finish]),
    ...waitOffer(o, stage, v, ctx, true),
  ]
}

function holderStep(o: Order, stage: Stage, v: Viewer, ctx: StepContext): NextStep {
  const row = rowOf(o, stage)
  const code = o.srv?.code ?? ''
  const since = workChoice(o, stage, v.id).since
  const checked = CHECKS[stage]
  const line = since ? workingLine(since) : checkpointLine(row, ctx, 'Your part')
  if (checked) return rateStep(o, stage, checked, v, ctx, line)
  if (stage === 'rts') {
    const sendWhy = unratedWhy(o, ctx) ?? moveWhy(o, 'sent')
    const waitAction = waitOffer(o, stage, v, ctx, true)
    const working = !!since
    const actions =
      code === 'upload'
        ? [act('mark-sent', 'Mark sent', sendWhy, true), ...(working ? [act('pause', 'Pause')] : []), ...waitAction]
        : [
            act('upload', 'Start upload', moveWhy(o, 'upload'), true),
            act('mark-sent', 'Mark sent', sendWhy),
            working ? act('pause', 'Pause') : act('start', 'Start work', startWhy(o, workChoice(o, stage, v.id).why)),
            ...waitAction,
          ]
    return { kind: 'deliver', stage, title: 'Your stage: RTS', line: ratingLine(o, ctx) || line, actions }
  }
  const next = nextOf(stage)
  return { kind: 'work', stage, title: `Your stage: ${TITLE[stage]}`, line, actions: workActions(o, stage, v, ctx, next ? TITLE[next] : 'the next stage') }
}

function rateWhy(o: Order, stage: Stage, checked: 'search' | 'typing', v: Viewer): string | null {
  const work = rowOf(o, checked)
  if (work?.finishedBy && work.finishedBy === v.id) return `You worked ${TITLE[checked]}, so you can never rate your own work.`
  const sv = seen(o)
  if (sv) {
    const row = rowOf(o, stage)
    const opensFirst = row?.status === 'assigned' && row.assignee === v.id && sv.mayStart
    return sv.mayRate || opensFirst ? moveWhy(o, onward(stage), true) : (sv.refusals.rate ?? null)
  }
  const srv = o.srv
  if (!srv) return null
  const open = { ...srv, stages: srv.stages.map((s) => (s.stage === stage && (s.status === 'assigned' || s.status === 'unplaced') && (s.assignee ?? v.id) === v.id ? { ...s, status: 'in_progress' as const } : s)) }
  return rateChance(open, checked, v.id, v.caps.has('quality.rate')).why
}

function rateStep(o: Order, stage: Stage, checked: 'search' | 'typing', v: Viewer, ctx: StepContext, line: string): NextStep {
  const work = rowOf(o, checked)
  const worker = nameOf(ctx, work?.finishedBy, undefined)
  const title = worker ? `Check ${worker}'s ${checked}` : `Check the ${checked}`
  const next = nextOf(stage)
  const actions = [act('rate-pass', `Rate & pass to ${next ? TITLE[next] : 'the next stage'}`, rateWhy(o, stage, checked, v), true)]
  const sv = seen(o)
  if (sv ? offered(sv, checked) : v.caps.has('orders.move') || (!!v.id && rowOf(o, stage)?.assignee === v.id)) actions.push(act('send-back', `Send back to ${TITLE[checked]}`))
  const choice = workChoice(o, stage, v.id)
  actions.push(choice.since ? act('pause', 'Pause') : act('start', 'Start work', startWhy(o, choice.why)))
  actions.push(...waitOffer(o, stage, v, ctx, true))
  return { kind: 'rate', stage, title, line, actions }
}

function waitingStep(o: Order, v: Viewer, ctx: StepContext): NextStep {
  const srv = o.srv
  const code = srv?.code ?? ''
  const from = stageOf(srv?.resume ?? '')
  const row = from ? rowOf(o, from) : undefined
  const holds = !!row && row.assignee === v.id
  const lead = v.caps.has('orders.move')
  const back = from ? TITLE[from] : 'the order'
  const allowed = from ? waitCodes(o, from, v, ctx, holds) : []
  const sv = seen(o)
  const lifts = sv ? !!srv?.resume && offered(sv, srv.resume) : lead || allowed.includes(code)
  const others = allowed.filter((c) => c !== code)
  const switchTo = others.length ? [waitAct('Switch waiting status', others)] : []
  const actions: StepAction[] =
    holds && lifts
      ? [act('resume', `It is in: resume ${back}`, null, true), ...switchTo, ...(lead ? [act('move-to', 'Move to…')] : [])]
      : lead
        ? [act('resume', 'Take off waiting', null, true), act('move-to', 'Move to…')]
        : lifts
          ? [act('resume', 'Take off waiting', null, true), ...switchTo]
          : []
  const who = nameOf(ctx, row?.assignee, row)
  const status = statusesOf(ctx).find((s) => s.code === code)?.name ?? code
  const goesBack = `goes back to ${back}${who ? `, ${who}` : ''}`
  if (code === 'doc_req' && ctx.docReqBy && ctx.docReqBy === v.id)
    return {
      kind: 'waiting',
      stage: from,
      title: `Your stage · ${status}: get the documents for ${back}`,
      line: `The clock is paused. When the documents are in, it ${goesBack}.`,
      actions: [act('resume', `Documents in: send back to ${back}`, null, true)],
    }
  const getter = code === 'doc_req' && ctx.docReqBy ? nameOf(ctx, ctx.docReqBy) : null
  return {
    kind: 'waiting',
    stage: from,
    title: `Waiting · ${status}`,
    line: joinLine(`Clock paused · ${goesBack}`, getter ? `${getter} is getting the documents` : '', lead ? checkpointLine(row, ctx, back) : ''),
    actions,
  }
}

function leadStep(o: Order, stage: Stage, v: Viewer, ctx: StepContext): NextStep {
  const row = rowOf(o, stage)
  const who = nameOf(ctx, row?.assignee, row)
  const since = row?.workingSince ?? null
  const next = nextOf(stage)
  const canAssign = v.caps.has('assign.manage')
  const canMove = v.caps.has('orders.move')
  const actions: StepAction[] = []
  if (!row?.assignee && canAssign) actions.push(act('assign', `Assign ${TITLE[stage]}`, null, true))
  if (canMove) {
    const code = o.srv?.code ?? ''
    const checked = CHECKS[stage]
    const unrated = checked ? unratedWhy(o, ctx, [checked]) : stage === 'rts' && code === 'upload' ? unratedWhy(o, ctx) : null
    const why = unrated ?? moveWhy(o, onward(code))
    const label = next ? `Move on to ${TITLE[next]}` : code === 'upload' ? 'Mark sent' : 'Move on to Upload'
    const sv = seen(o)
    const rates = sv ? sv.mayRate : ctx.rateOpensQc ? rateWhy(o, stage, checked ?? 'search', v) === null : !!o.srv && !!checked && rateChance(o.srv, checked, v.id, true).ok
    if (checked && (unrated || why === UNRATED) && !row?.assignee && v.caps.has('quality.rate') && rates)
      actions.push(act('rate-pass', `Rate & pass to ${next ? TITLE[next] : 'the next stage'}`, null, !actions.length))
    if (row?.status === 'finished' || code === 'upload') actions.push(act('move-on', label, why, !actions.length))
    actions.push(act('move-to', 'Move to…'))
  }
  if (!canMove) actions.push(...waitOffer(o, stage, v, ctx, false))
  const title = who ? `${TITLE[stage]} · ${who} is ${since ? 'working on it' : 'on it'}` : `${TITLE[stage]} · Nobody has it yet`
  const line = joinLine(since ? workingLine(since) : '', checkpointLine(row, ctx, TITLE[stage]))
  return { kind: 'lead', stage, title, line, actions }
}

function viewStep(o: Order, stage: Stage | null, v: Viewer, now: Date, ctx: StepContext): NextStep {
  const row = stage ? rowOf(o, stage) : undefined
  const who = nameOf(ctx, row?.assignee, row)
  const since = row?.workingSince ?? null
  const at = stage ? STAGES.indexOf(stage) : -1
  const mine = STAGES.find((s, i) => i > at && rowOf(o, s)?.assignee === v.id)
  const head = stage ? TITLE[stage] : 'This order'
  const state = who ? `${head} is with ${who}${since ? `, working ${spanText(now.getTime() - since.getTime())}` : ''}` : `${head} has nobody yet`
  const reach = mine ? ` It reaches you at ${TITLE[mine]}.` : ''
  const actions = stage ? waitOffer(o, stage, v, ctx, false) : []
  const line = actions.length ? `${state}. You can move it to waiting.${reach}` : `View only. ${state}.${reach}`
  return { kind: 'view', stage, title: '', line, actions }
}

export function nextStep(order: Order, viewer: Viewer, now: Date, given: StepContext = {}): NextStep {
  const ctx = { ...given, ref: given.seed ? checkpointInstant(now) : now }
  const srv = order.srv
  const code = srv?.code ?? ''
  const reopen = viewer.caps.has('orders.reopen') ? [act('reopen', 'Reopen')] : []
  if (code === 'canceled') {
    const by = ctx.cancelledBy ? ` by ${ctx.cancelledBy}` : ''
    const why = srv?.cancelReason ? ` · ${srv.cancelReason}` : ''
    return { kind: 'cancelled', stage: null, title: 'Cancelled', line: `Cancelled${by}${why}`, actions: reopen }
  }
  if (code === 'sent') {
    const at = order.sentAt
    const timing = at && at.getTime() > order.due.getTime() ? 'late' : 'on time'
    const line = at ? `Delivered ${timing}, ${fmtDT(at)} ${TZ}, by ${(ctx.deliveredBy ?? 'email')}` : 'Delivered'
    return { kind: 'sent', stage: null, title: 'Sent', line, actions: reopen }
  }
  if (statusesOf(ctx).some((s) => s.code === code)) return waitingStep(order, viewer, ctx)
  const stage = stageOf(code)
  const row = stage ? rowOf(order, stage) : undefined
  if (stage && row?.assignee === viewer.id) return holderStep(order, stage, viewer, ctx)
  if (stage && (viewer.caps.has('orders.move') || viewer.caps.has('assign.manage'))) return leadStep(order, stage, viewer, ctx)
  return viewStep(order, stage, viewer, now, ctx)
}
