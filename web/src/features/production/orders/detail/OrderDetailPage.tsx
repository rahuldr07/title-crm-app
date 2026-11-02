import { useState, type ReactNode } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo, useMayOpen } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useShortcuts, type ShortcutKeys } from '@/shared/hooks/useShortcuts'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip, Status } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useSession } from '@/domain/auth/SessionProvider'
import { refusal } from '@/domain/auth/permissions'
import { nextInQueue, useQueue } from '@/domain/orders/dayLoad'
import { useQcRules } from '@/domain/quality/qcRules'
import { docsOf, mayOpenOrder, ratingsOf, orderAsEdited, orderById, partiesOf, useOrderState, workingOn, type QcField, type StageRating } from '@/domain/orders/orders'
import { DOC_WORK, FINDINGS_WORK, NOTE_WORK, addNote, headerRefusal, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { rateRefusal, ratedForSending, unratedStages } from '@/domain/orders/ratings'
import { statusChoices } from '@/domain/orders/statusMoves'
import { useOrderBook } from '@/domain/orders/orderBook'
import { mayCancel, mayReopen } from '@/domain/orders/orderMoves'
import { orderState, dueMeta } from '@/domain/orders/orderState'
import { useOrderByNumber, useOrderDetail, useOrderWritesPending } from '@/domain/orders/useOrdersServer'
import { countyName, useCoverage } from '@/domain/counties/counties'
import { curStageOf, orderPlan } from '@/domain/assignment/sla'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useStageName } from '@/domain/company/naming'
import { useStaff } from '@/domain/people/roster'
import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { lastOrdersView } from '@/features/production/orders/ordersView'
import { OrderAside } from './OrderAside'
import { OrderAssignmentTab } from './OrderAssignmentTab'
import { OrderCostsTab } from './OrderCostsTab'
import { OrderCountyLinksTab } from './OrderCountyLinksTab'
import { OrderDetailsTab } from './OrderDetailsTab'
import { OrderDocumentsTab } from './OrderDocumentsTab'
import { OrderHistoryTab } from './OrderHistoryTab'
import { OrderNotesTab } from './OrderNotesTab'
import { OrderQualityTab } from './OrderQualityTab'
import { OrderTrack } from './OrderTrack'
import { NotYourOrder } from './OrderUnavailable'
import { ServerQualityTab } from './ServerQualityTab'
import { costTotalOf, historyRows, withScore } from './orderDetail'
import { useOrderFlows } from './useOrderFlows'
import { useServerMoves } from './useServerMoves'

const SERVER_NOTE = 'The server does not hold this field yet, so it cannot be edited on a record that came from it.'

const TABS = ['Details', 'Assignment', 'Quality', 'Documents', 'Costs', 'History', 'Notes', 'County links'] as const
type Tab = (typeof TABS)[number]

function OrderKeys(keys: ShortcutKeys) {
  useShortcuts(keys)
  return null
}

function OrderView({ base }: { base: Order }) {
  const everyone = useStaff()
  const statuses = useStatuses()
  const { counties } = useCoverage()
  const st = (k: string) => statusName(k, statuses)
  const stageName = useStageName()
  const navigate = useGo()
  const { me, can } = useSession()
  const mayOpenCompany = useMayOpen('company')
  const { toast } = useUi()
  const notBuilt = useNotBuilt()
  const qcRules = useQcRules()
  const queue = useQueue(me)
  const [note, setNote] = useState('')
  const [fault, refuse] = useRefusal()
  const [noteFault, refuseNote] = useRefusal()
  const [scoring, setScoring] = useState<Record<string, StageRating>>({})
  const asked = useSearch({ from: '/orders/$orderId' }).tab
  const tab: Tab = TABS.find((t) => t === asked && (t !== 'Costs' || can('pricing'))) ?? 'Details'
  const setTab = (t: Tab) =>
    navigate({ to: '/orders/$orderId', params: { orderId: base.id }, search: t === 'Details' ? {} : { tab: t }, replace: true })

  const writing = useOrderWritesPending()
  const detail = useOrderDetail(base.srv?.uuid)
  const server = useServerMoves(orderAsEdited(base))
  const w = workingOn(base.id)
  const o = orderAsEdited(base, w)
  const flows = useOrderFlows({ o, w, refuse, onDefectLogged: () => setTab('Notes') })
  const assign = o.a

  const plan = orderPlan(o)
  const srv = o.srv
  const county = counties.find((c) => c.n === o.co && c.st === o.st)
  const costTotal = costTotalOf(w.costs)
  const worked = STAGES.filter((s) => assign[s])
  const rated = ratedForSending(o.id) || !!o.done
  const unrated = o.done ? [] : unratedStages(o)
  const whyNot = Object.fromEntries(
    unrated.flatMap((s) => {
      const why = rateRefusal(me, o, s)
      return why ? [[s, why]] : []
    }),
  )
  const rateable = unrated.filter((s) => !whyNot[s])
  const moves = statusChoices(me, o)
  const rateStage = (s: string, fn: (r: StageRating) => StageRating) =>
    setScoring((prev) => ({ ...prev, [s]: fn(prev[s] ?? { who: assign[s] ?? '', scores: {}, comment: '' }) }))
  const ratingRequired = qcRules.find((r) => r.k === 'mand')?.on ?? false

  const { serverMoves, moveOff, cancelOff, reopenOff, wireStatuses } = server

  const notOnServer = (what: string): ReactNode => (
    <Banner tone="info" title={`${what} are not on the server yet`}>
      They stay in the seed data, which is not this company’s, so this tab is off for a record that came from the server.
    </Banner>
  )

  const postNote = () => {
    const v = note.trim()
    if (!v) return void refuseNote('Nothing to add — type the note first.')
    if (!refuseNote(addNote(me, o.id, v))) return
    setNote('')
    toast({ title: 'Note added', rec: o.id })
  }

  const stageNow = o.done ? null : curStageOf(o)
  const mine = !!stageNow && assign[stageNow] === me.id
  const mayFinish = !!stageNow && (mine || can('assign'))

  const openNext = () => {
    const next = nextInQueue(queue, o.id)
    if (!next) return toast({ title: 'Nothing else is waiting in your queue', text: 'Every other stage given to you today is finished.', tone: 'info' })
    navigate({ to: '/orders/$orderId', params: { orderId: next.id } })
  }

  const rate = () => {
    setTab('Quality')
    requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>('main [role="tabpanel"]')
      const first = panel?.querySelector<HTMLElement>('[role="combobox"]') ?? panel
      first?.focus()
    })
  }

  const save = () => {
    const n = Object.keys(w.edits).length
    toast(
      n
        ? { title: `${n} change${n === 1 ? '' : 's'} held`, rec: o.id, text: 'This session, until the API accepts writes.' }
        : { title: 'Nothing has changed on this order', rec: o.id, tone: 'info' },
    )
  }

  return (
    <>
      <OrderKeys {...(srv ? { n: openNext } : { n: openNext, f: () => stageNow && mayFinish && flows.finish(stageNow), r: rate })} />
      <PageHead
        parent={{ to: '/orders', label: 'Orders', search: lastOrdersView() }}
        title={o.prop || o.id}
        sub={`${o.id} · ${o.cl} · ${o.pr} · ${o.co ? `${countyName(o.co, o.st)}, ` : ''}${o.st}`}
        actions={
          <>
            <Status code={o.stt} />
            {orderState(o) === 'late' ? <Chip kind="d">{dueMeta(o.due).rel}</Chip> : null}
            <Btn variant="outline" onClick={() => navigate({ to: '/commitment', search: { order: o.id } })}>
              Open report
            </Btn>
            {srv ? (
              <>
                <Btn variant="outline" busy={writing} {...blockedBy(cancelOff, o.stt === 'canc' && 'This order is already cancelled.', !mayCancel(srv.code, wireStatuses) && 'This order is locked or finished, so it cannot be cancelled.')} onClick={server.openCancel}>
                  Cancel order
                </Btn>
                {mayReopen(srv.code) ? (
                  <Btn variant="outline" {...blockedBy(reopenOff)} busy={writing} onClick={server.openReopen}>
                    Reopen
                  </Btn>
                ) : null}
                <Btn busy={writing} {...blockedBy(moveOff, !serverMoves.length && 'This order has no status it can move to.')} onClick={server.openMove}>
                  Move
                </Btn>
              </>
            ) : (
              <Btn variant={mayFinish ? 'outline' : 'primary'} onClick={save}>
                Save
              </Btn>
            )}
            {!srv && mayFinish && stageNow ? (
              <Btn onClick={() => flows.finish(stageNow)}>{mine ? `Finish ${stageName(stageNow)}` : `Mark ${stageName(stageNow)} finished`}</Btn>
            ) : null}
          </>
        }
      />

      <OrderTrack o={o} statuses={statuses} />

      <div className="grid gap-6 min-[1080px]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0">
          <Tabs tabs={TABS.filter((t) => t !== 'Costs' || can('pricing'))} value={tab} onChange={setTab}>
            {tab === 'Details' || tab === 'Assignment' ? <Fault text={fault} /> : null}
            {tab === 'Details' ? (
              <OrderDetailsTab
                o={o}
                parties={partiesOf(base, w)}
                plan={plan}
                pricing={can('pricing')}
                statusKeys={moves.keys}
                statusWhy={moves.why}
                mayOpenCompany={mayOpenCompany}
                navigate={navigate}
                field={flows.field}
                locks={srv ? { header: SERVER_NOTE, findings: SERVER_NOTE } : { header: headerRefusal(me), findings: stageWorkRefusal(me, o.id, FINDINGS_WORK) }}
                statusNote={moveOff ?? (srv && !serverMoves.length ? `${o.id} has nowhere to move from ${st(o.stt)}.` : null)}
              />
            ) : null}

            {tab === 'Assignment' && srv ? notOnServer('Stage assignments') : null}
            {tab === 'Assignment' && !srv ? (
              <OrderAssignmentTab
                assign={assign}
                everyone={everyone}
                locked={refusal(me, 'assign', 'Assigning work')}
                navigate={navigate}
                onAssignAll={flows.assignAll}
                onPick={flows.setStage}
              />
            ) : null}

            {tab === 'Quality' && srv ? <ServerQualityTab srv={srv} order={o.id} /> : null}
            {tab === 'Quality' && !srv ? (
              <OrderQualityTab
                assign={assign}
                worked={worked}
                rated={rated}
                required={ratingRequired}
                unrated={unrated}
                rateable={rateable}
                whyNot={whyNot}
                stored={ratingsOf(o.id)}
                scoring={scoring}
                mayQc={can('qc')}
                onScore={(s, field: QcField, v) => rateStage(s, (r) => withScore(r, field, v))}
                onComment={(s, text) => rateStage(s, (r) => ({ ...r, comment: text }))}
                onSave={() => flows.saveRatings(scoring, rateable, ratingRequired, () => setScoring({}))}
                onDefect={flows.openDefect}
                onGoToAssignment={() => setTab('Assignment')}
              />
            ) : null}

            {tab === 'Documents' && srv ? notOnServer('Documents') : null}
            {tab === 'Documents' && !srv ? <OrderDocumentsTab orderId={o.id} docs={docsOf(o.id)} notBuilt={notBuilt} locked={stageWorkRefusal(me, o.id, DOC_WORK)} /> : null}

            {tab === 'Costs' && srv ? notOnServer('Pass-through costs') : null}
            {tab === 'Costs' && !srv ? <OrderCostsTab costs={w.costs} fee={o.fee} costTotal={costTotal} onAdd={flows.openCost} /> : null}

            {tab === 'History' ? (
              <OrderHistoryTab
                rows={srv ? (detail.history ?? []) : historyRows(base, w.events)}
                server={!!srv}
                problem={srv && detail.failed ? 'The history could not be read from the server. Reload to try again.' : null}
              />
            ) : null}

            {tab === 'Notes' && srv ? notOnServer('Notes') : null}
            {tab === 'Notes' && !srv ? (
              <>
                <Fault text={noteFault} />
                <OrderNotesTab note={note} notes={w.notes} onNote={setNote} onPost={postNote} locked={stageWorkRefusal(me, o.id, NOTE_WORK)} />
              </>
            ) : null}

            {tab === 'County links' ? <OrderCountyLinksTab co={o.co} st={o.st} county={county} navigate={navigate} /> : null}
          </Tabs>
        </div>
        <OrderAside o={o} pricing={can('pricing')} />
      </div>
    </>
  )
}

export default function OrderDetail() {
  const { orderId } = useParams({ from: '/orders/$orderId' })
  const navigate = useGo()
  const { me } = useSession()
  useOrderState()
  const book = useOrderBook()
  const base = orderById(orderId)
  const lookup = useOrderByNumber(orderId, book.server && !base && !book.loading)

  if (!base && book.server && (book.loading || lookup.loading)) {
    return <Note top={12}>Loading the order from the server.</Note>
  }
  if (!base) return <NotFoundRecord what="order" backTo="/orders" backLabel="Orders" search={lastOrdersView()} />

  const o = orderAsEdited(base, workingOn(base.id))
  if (!mayOpenOrder(me, o)) return <NotYourOrder who={me.n} orderId={o.id} onBack={() => navigate({ to: '/mywork' })} />
  return <OrderView base={base} />
}
