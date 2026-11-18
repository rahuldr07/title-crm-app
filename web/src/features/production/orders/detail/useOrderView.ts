import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { curIdx, orderPlan } from '@/domain/assignment/sla'
import { statusCode, statusKey, usd } from '@/domain/clients/clients.map'
import { useBook, useProducts } from '@/domain/clients/clientBook'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { countyName, useCoverage } from '@/domain/counties/counties'
import { sumMoney } from '@/domain/invoices/invoices.map'
import { useDepartments } from '@/domain/company/departments'
import { useWorkflow, worksOf } from '@/domain/company/workflow'
import { nextStep, type StepContext } from '@/domain/orders/nextStep'
import { allowedTargets } from '@/domain/orders/orderMoves'
import { orderRefusal } from '@/domain/orders/orderBook'
import { statusChoices } from '@/domain/orders/statusMoves'
import { NOTE_WORK, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { refusal } from '@/domain/auth/permissions'
import { etWall, viewerFrom } from '@/domain/orders/orders.map'
import { orderAsEdited, partiesOf, ratingsOf, workingOn } from '@/domain/orders/orders'
import { useOrderPage } from '@/domain/orders/useOrderPage'
import { useOrderDetail } from '@/domain/orders/useOrdersServer'
import { accountName } from '@/domain/people/accountName'
import { useStaff, whoName } from '@/domain/people/roster'
import { useQcRules } from '@/domain/quality/qcRules'
import { useOrderRatings, useQualitySettings } from '@/domain/quality/useQualityServer'
import { now, wallNow } from '@/shared/lib/clock'
import { money, r2 } from '@/shared/lib/format'
import { eventKind, type FeedCost, type FeedEvent, type FeedNote } from './activityFeed'
import { costTotalOf, historyRows } from './orderDetail'
import { checkedBy, feedEvents, hereOf, moveChoices, railSteps, seedCaps, seedCosts, seedNotes, seedRated, seedServer, seedStep, serverRated, stageNameOf } from './orderView'

const DEFECT_AT = 3

function waitFactsOf(events: readonly FeedEvent[], waiting: readonly string[]) {
  const last = [...events].reverse().find((e) => eventKind(e.what, waiting, e.detail) === 'waiting')
  if (!last) return { reason: null, by: null, at: null }
  const parts = last.detail.split(' · ').slice(1).filter(Boolean)
  return { reason: parts.join(' · ') || null, by: last.by, at: last.at }
}

export function useOrderView(base: Order) {
  const { me, can, account } = useSession()
  const staff = useStaff()
  const statuses = useStatuses()
  const stageName = useStageName()
  const { counties } = useCoverage()
  const products = useProducts()
  const qcRules = useQcRules()
  const quality = useQualitySettings()
  const { statusDetail } = useBook()
  const wf = useWorkflow()
  const depts = useDepartments()
  const w = workingOn(base.id)
  const o = orderAsEdited(base, w)
  const real = o.srv
  const page = useOrderPage(real?.uuid)
  const detail = useOrderDetail(real?.uuid)
  const ratings = useOrderRatings(real?.uuid)
  const plan = real ? null : orderPlan(o)
  const myId = real ? (account?.account_id ?? null) : me.id
  const name = (id: string) => (real ? accountName(id, staff, { accountId: account?.account_id, name: account?.name }) : whoName(id))
  const waitCodes = wf.statuses.map((s) => s.code)
  const sv = page.detail?.viewer ? viewerFrom(page.detail.viewer) : null
  const srv = real ? { ...real, viewer: sv } : seedServer({ stt: o.stt, a: o.a, was: o.was, at: curIdx(o), checkpoints: Object.fromEntries((plan?.rows ?? []).map((r) => [r.stage, r.at])), name, waits: waitCodes })
  const rated = real ? serverRated(ratings.data ?? [], name) : seedRated(ratingsOf(o.id), name)
  const title = (key: string) => stageName(stageNameOf(key))
  const waitName = (code: string) => statusName(statusKey(code), statuses)
  const names = new Map(srv.stages.flatMap((s) => [s.assignee, s.finishedBy]).filter((id): id is string => !!id).map((id) => [id, id === myId && real ? (account?.name ?? name(id)) : name(id)]))
  const person = real ? undefined : staff.find((p) => p.id === myId)
  const departments = depts.filter((d) => person?.dep.includes(d.n)).map((d) => d.id)
  const ctx: StepContext = {
    names,
    waits: wf.waits,
    statuses: wf.statuses,
    works: worksOf(wf, departments),
    rated,
    scale: wf.scale,
    ratingRequired: real ? !!quality.required : (qcRules.find((r) => r.k === 'mand')?.on ?? false),
    rateOpensQc: !real,
  }
  const caps = real ? new Set(account?.capabilities ?? []) : seedCaps(can)
  const raw = nextStep({ ...o, srv }, { id: myId ?? '', caps }, real ? wallNow() : now(), ctx)
  const step = real ? raw : seedStep(raw)
  const at = step.stage ? srv.stages.findIndex((s) => s.stage === step.stage) : -1
  const after = at >= 0 ? srv.stages[at + 1] : undefined
  const checked = checkedBy(step.stage)
  const workerId = checked ? srv.stages.find((s) => s.stage === checked)?.finishedBy : null

  const waiting = wf.statuses.map((s) => s.name)
  const events: FeedEvent[] = real ? feedEvents(detail.history ?? []) : feedEvents(historyRows(base, w.events))
  const notes: FeedNote[] = real ? page.notes.map((n) => ({ id: n.id, at: etWall(n.created_at), by: n.author_name ?? name(n.author_id), text: n.body, mine: !!myId && n.author_id === myId })) : seedNotes(w.notes)
  const costs: FeedCost[] = real
    ? (page.costs ?? []).map((c) => ({ id: c.id, at: etWall(c.created_at), by: c.recorded_by_name ?? (c.recorded_by_id ? name(c.recorded_by_id) : 'Someone'), kind: c.description, payee: c.payee, amount: usd(c.amount), billable: c.billable }))
    : seedCosts(w.costs, money)
  const total = real ? usd(sumMoney((page.costs ?? []).map((c) => c.amount))) : money(costTotalOf(w.costs))
  const fee = !can('pricing')
    ? null
    : real
      ? real.feeText
        ? { fee: usd(real.feeText), sum: usd(sumMoney([real.feeText, ...(page.costs ?? []).map((c) => c.amount)])) }
        : null
      : { fee: money(o.fee), sum: money(r2(o.fee + costTotalOf(w.costs))) }
  const told = real?.waiting ?? waitFactsOf(events, waiting)
  const here = hereOf(srv, waitCodes)
  const holder = srv.stages.find((s) => s.stage === here)?.assignee
  const allowed = real
    ? (sv ? sv.targets.map((t) => t.code) : allowedTargets(real, Object.values(statusDetail))).filter((c) => c !== 'canceled' || !orderRefusal('cancel', 'Cancelling an order'))
    : statusChoices(me, o).keys.map(statusCode)
  const onOrder = !!myId && srv.stages.some((s) => s.assignee === myId || s.finishedBy === myId)
  const noteOff = !real
    ? stageWorkRefusal(me, o.id, NOTE_WORK)
    : page.failed
      ? 'The notes could not be read from the server. Reload to try again.'
      : sv
        ? sv.mayNote
          ? null
          : (sv.refusals.note ?? 'You cannot add a note to this order.')
        : caps.has('orders.move') || (!!myId && holder === myId)
        ? null
        : onOrder
          ? 'A note is added by whoever holds the stage the order is on now, or by a lead.'
          : 'You are not on this order, so you cannot add notes to it.'
  const chargeNote = real && page.failed ? 'The charges could not be read from the server. Reload to try again.' : null
  const addOff = !real
    ? refusal(me, 'pricing', 'Adding a charge to an order')
    : sv
      ? sv.mayAddCharge
        ? null
        : (sv.refusals.add_charge ?? 'You cannot add a charge to this order.')
      : 'Adding a charge waits until the order has loaded.'

  const parties = real ? null : partiesOf(base, w)
  const product = products.find((p) => p.id === o.pr)
  const county = counties.find((c) => c.n === o.co && c.st === o.st)
  const info = page.detail
  const facts = {
    order: [
      ['Client', [o.cl, o.ref ? `file ${o.ref}` : info?.client_file_number ? `file ${info.client_file_number}` : null].filter(Boolean).join(' · ')],
      ['Product', product ? `${o.pr} · ${product.n}` : o.pr],
      ...(real ? [['Turnaround', real.tier === 'standard' ? 'Standard' : `${real.tier[0]?.toUpperCase()}${real.tier.slice(1)}`]] : []),
      ['Instructions', real ? (info?.instructions ?? '') : (o.instr ?? '')],
    ].filter(([, v]) => !!v) as [string, string][],
    parties: [
      ['Address', w.edits.ad ?? o.prop],
      ['County', o.co ? `${countyName(o.co, o.st)}, ${o.st}` : o.st],
      ['Parcel', real ? (info?.parcel_number ?? '') : (parties?.parcel ?? '')],
      ['Borrower', parties?.borrower ?? ''],
      ['Seller', real ? '' : (o.seller ?? '')],
      ['Effective date', real ? (info?.effective_on ?? '') : (parties?.effective ?? '')],
    ].filter(([, v]) => !!v) as [string, string][],
    promise: real ? `${real.promiseHours}h promise` : `${plan?.slaH ?? 0}h promise`,
  }

  return {
    o,
    srv,
    step,
    rated,
    me: myId,
    title,
    waitName,
    rail: railSteps({ srv, me: myId, title, waitName, rated, now: real ? wallNow() : now(), waits: waitCodes }),
    choices: moveChoices(srv, allowed.filter((c) => !wf.statuses.some((s) => s.retired && s.code === c)), waitCodes),
    waits: wf.statuses,
    worker: workerId ? (names.get(workerId) ?? name(workerId)) : null,
    next: after ? { title: title(after.stage), who: after.assignee ? (names.get(after.assignee) ?? name(after.assignee)) : null } : null,
    wait: { reason: told.reason, by: told.by, at: told.at, backTo: `${title(here)}${holder ? `, ${names.get(holder) ?? name(holder)}` : ''}` },
    feed: { events, notes, costs, waiting },
    charges: { costs, total, fee, note: chargeNote, addOff },
    noteOff,
    facts,
    county,
    place: o.co ? `${countyName(o.co, o.st)}, ${o.st}` : o.st,
    scale: wf.scale,
    defectAt: real ? quality.defectAt : DEFECT_AT,
    pricing: can('pricing'),
  }
}
