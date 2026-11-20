import type { Order, ServerOrder } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { DOC_REQ, curIdx, orderPlan } from '@/domain/assignment/sla'
import { statusKey } from '@/domain/clients/clients.map'
import { useStageName } from '@/domain/company/naming'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useDepartments } from '@/domain/company/departments'
import { useWorkflow, worksOf } from '@/domain/company/workflow'
import { nextStep, type NextStep, type StepContext } from '@/domain/orders/nextStep'
import { viewerFrom } from '@/domain/orders/orders.map'
import { canAct, orderAsEdited, ratingsOf, workingOn, type EditedOrder } from '@/domain/orders/orders'
import { seedCaps, seedRated, seedServer, seedStep, serverRated, stageNameOf } from '@/domain/orders/stepView'
import { useOrderPage } from '@/domain/orders/useOrderPage'
import { accountName } from '@/domain/people/accountName'
import { useStaff, whoName } from '@/domain/people/roster'
import { useQcRules } from '@/domain/quality/qcRules'
import { useOrderRatings, useQualitySettings } from '@/domain/quality/useQualityServer'
import { now, wallNow } from '@/shared/lib/clock'

export interface OrderStep {
  o: EditedOrder
  srv: ServerOrder
  step: NextStep
  next: { title: string; who: string | null } | null
  myId: string | null
  name: (id: string) => string
  title: (stageKey: string) => string
  waitName: (code: string) => string
  rated: NonNullable<StepContext['rated']>
  names: Map<string, string>
  caps: Set<string>
  act: boolean
  reading: boolean
}

export function useOrderStep(base: Order): OrderStep {
  const { me, can, account } = useSession()
  const staff = useStaff()
  const statuses = useStatuses()
  const stageName = useStageName()
  const qcRules = useQcRules()
  const quality = useQualitySettings()
  const wf = useWorkflow()
  const depts = useDepartments()
  const w = workingOn(base.id)
  const o = orderAsEdited(base, w)
  const real = o.srv
  const page = useOrderPage(real?.uuid)
  const ratings = useOrderRatings(real?.uuid)
  const plan = real ? null : orderPlan(o)
  const myId = real ? (account?.account_id ?? null) : me.id
  const name = (id: string) => (real ? accountName(id, staff, { accountId: account?.account_id, name: account?.name }) : whoName(id))
  const waitCodes = wf.statuses.map((s) => s.code)
  const sv = page.detail?.viewer ? viewerFrom(page.detail.viewer) : null
  const srv = real ? { ...real, viewer: sv } : seedServer({ stt: o.stt, a: o.a, was: o.was, at: curIdx(o), checkpoints: Object.fromEntries((plan?.rows ?? []).map((r) => [r.stage, r.at])), name, waits: waitCodes })
  const reading = !!real && !page.detail && !page.failed
  const act = !reading && canAct(real ? { ...o, srv } : o, me)
  const rated = real ? serverRated(ratings.data ?? [], name) : seedRated(ratingsOf(o.id), name)
  const title = (key: string) => stageName(stageNameOf(key))
  const waitName = (code: string) => statusName(statusKey(code), statuses)
  const names = new Map([...srv.stages.flatMap((s) => [s.assignee, s.finishedBy]), real ? null : o.a[DOC_REQ]].filter((id): id is string => !!id).map((id) => [id, id === myId && real ? (account?.name ?? name(id)) : name(id)]))
  const person = real ? undefined : staff.find((p) => p.id === myId)
  const departments = depts.filter((d) => person?.dep.includes(d.n)).map((d) => d.id)
  const ctx: StepContext = {
    names,
    waits: wf.waits,
    statuses: wf.statuses,
    works: act ? worksOf(wf, departments) : new Set<string>(),
    rated,
    scale: wf.scale,
    ratingRequired: real ? !!quality.required : (qcRules.find((r) => r.k === 'mand')?.on ?? false),
    rateOpensQc: !real,
    docReqBy: real ? null : (o.a[DOC_REQ] ?? null),
    seed: !real,
  }
  const caps = real ? new Set(account?.capabilities ?? []) : seedCaps(can)
  const raw = nextStep({ ...o, srv }, { id: myId ?? '', caps }, real ? wallNow() : now(), ctx)
  const step = real ? raw : seedStep(raw)
  const at = step.stage ? srv.stages.findIndex((s) => s.stage === step.stage) : -1
  const after = at >= 0 ? srv.stages[at + 1] : undefined
  const next = after ? { title: title(after.stage), who: after.assignee ? (names.get(after.assignee) ?? name(after.assignee)) : null } : null
  return { o, srv, step, next, myId, name, title, waitName, rated, names, caps, act, reading }
}
