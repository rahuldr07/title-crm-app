import { useState, type ReactNode } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo, useMayOpen } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useShortcuts, type ShortcutKeys } from '@/shared/hooks/useShortcuts'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Status } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { CopyButton } from '@/shared/ui/CopyButton'
import { RowActions } from '@/shared/ui/RowActions'
import { Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useSession } from '@/domain/auth/SessionProvider'
import { refusal } from '@/domain/auth/permissions'
import { nextInQueue, useQueue } from '@/domain/orders/dayLoad'
import { useQcRules } from '@/domain/quality/qcRules'
import { docsOf, mayOpenOrder, onServerOrder, ratingsOf, orderAsEdited, orderById, partiesOf, useOrderState, waitingOn, workingOn, type QcField, type StageRating } from '@/domain/orders/orders'
import { DOC_WORK, FINDINGS_WORK, NOTE_WORK, addNote, headerRefusal, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { billedRefusal } from '@/domain/orders/billedLock'
import { rateRefusal, ratedForSending, ratedStagesOf, unratedStages } from '@/domain/orders/ratings'
import { statusChoices } from '@/domain/orders/statusMoves'
import { useOrderBook } from '@/domain/orders/orderBook'
import { mayCancel, mayReopen } from '@/domain/orders/orderMoves'
import { useOrderByNumber, useOrderDetail, useOrderWritesPending } from '@/domain/orders/useOrdersServer'
import { ServerNotesTab } from './ServerNotesTab'
import { ServerOrderEdit } from './ServerOrderEdit'
import { ServerAssignmentTab } from './ServerAssignmentTab'
import { ServerCostsTab } from './ServerCostsTab'
import { countyName, useCoverage } from '@/domain/counties/counties'
import { DOC_REQ, curStageOf, isHeld, orderPlan } from '@/domain/assignment/sla'
import { statusName, useStatuses } from '@/domain/company/statuses'
import { useStageName } from '@/domain/company/naming'
import { useStaff, whoName } from '@/domain/people/roster'
import type { Order } from '@/data/types'
import { lastOrdersView } from '@/features/production/orders/ordersView'
import { TabPicker } from './TabPicker'
import { nobodyOn } from '@/features/production/orders/orderBoard'
import { OrderAssignmentTab } from './OrderAssignmentTab'
import { OrderCostsTab } from './OrderCostsTab'
import { OrderCountyLinksTab } from './OrderCountyLinksTab'
import { OrderDetailsTab } from './OrderDetailsTab'
import { OrderDocumentsTab } from './OrderDocumentsTab'
import { OrderHistoryTab } from './OrderHistoryTab'
import { OrderNotesTab } from './OrderNotesTab'
import { OrderQualityTab } from './OrderQualityTab'
import { OrderSummary, StepLine } from './OrderTrack'
import { WorkingLine } from './WorkingLine'
import { NotYourOrder } from './OrderUnavailable'
import { ServerQualityTab } from './ServerQualityTab'
import { costTotalOf, historyRows, isStatus, withScore } from './orderDetail'
import { useOrderFlows } from './useOrderFlows'
import { useServerMoves } from './useServerMoves'

const SERVER_NOTE = 'Read-only: the server does not hold these fields yet.'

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
  const { me, can, account } = useSession()
  const mayOpenCompany = useMayOpen('company')
  const { toast } = useUi()
  const notBuilt = useNotBuilt()
  const qcRules = useQcRules()
  const queue = useQueue(me)
  const [note, setNote] = useState('')
  const [fault, refuse] = useRefusal()
  const [noteFault, refuseNote] = useRefusal()
  const [scoring, setScoring] = useState<Record<string, StageRating>>({})
  const shownTabs = TABS.filter((t) => t !== 'Costs' || can('pricing'))
  const asked = useSearch({ from: '/orders/$orderId' }).tab
  const tab: Tab = TABS.find((t) => t === asked && (t !== 'Costs' || can('pricing'))) ?? 'Details'
  const setTab = (t: Tab) =>
    navigate({ to: '/orders/$orderId', params: { orderId: base.id }, search: t === 'Details' ? {} : { tab: t }, replace: true })

  const writing = useOrderWritesPending()
  const detail = useOrderDetail(base.srv?.uuid)
  const server = useServerMoves(orderAsEdited(base))
  const w = workingOn(base.id)
  const o = orderAsEdited(base, w)
  const flows = useOrderFlows({ o, w, refuse, onDefectLogged: () => setTab('Notes'), onAssignTab: () => setTab('Assignment') })
  const assign = o.a

  const plan = orderPlan(o)
  const srv = o.srv
  const county = counties.find((c) => c.n === o.co && c.st === o.st)
  const costTotal = costTotalOf(w.costs)
  const worked = ratedStagesOf(o)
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
  const viewOnly = !!srv && !can('all') && !onServerOrder(account?.account_id, o)

  const notOnServer = (what: string): ReactNode => (
    <Banner tone="info" title={`${what} are not on the server yet`} />
  )

  const postNote = () => {
    const v = note.trim()
    if (!v) return void refuseNote('Nothing to add — type the note first.')
    if (!refuseNote(addNote(me, o.id, v))) return
    setNote('')
    toast({ title: 'Note added', rec: o.id })
  }

  const stageNow = o.done ? null : o.stt === 'docreq' ? DOC_REQ : curStageOf(o)
  const mine = !!stageNow && assign[stageNow] === me.id
  const mayFinish = !!stageNow && (mine || can('assign'))
  const unowned = nobodyOn(o, stageNow)
  const waiting = !srv && stageNow && isHeld(o.stt) && o.stt !== 'docreq' ? `${o.id} is on ${st(o.stt)}, so ${stageName(stageNow)} waits until someone who sees every order takes it off ${st(o.stt)}.` : null
  const gaps = waitingOn(o).length
  const assignFirst = !!unowned && can('assign')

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

  const finishButton =
    !srv && mayFinish && stageNow && !assignFirst ? (
      <Btn {...blockedBy(unowned, waiting)} onClick={() => flows.finish(stageNow)}>
        {mine ? `Finish ${stageName(stageNow)}` : `Mark ${stageName(stageNow)} finished`}
      </Btn>
    ) : null
  const assignButton = assignFirst && tab !== 'Assignment' ? <Btn onClick={flows.assignAll}>Assign all</Btn> : null

  return (
    <>
      <OrderKeys {...(srv ? { n: openNext } : { n: openNext, f: () => stageNow && mayFinish && !unowned && !waiting && flows.finish(stageNow), r: rate })} />
      <PageHead
        title={o.id}
        copy="order number"
        sub={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status code={o.stt} />
            <span className="inline-flex items-center gap-1">
              {[o.prop, o.co ? `${countyName(o.co, o.st)}, ${o.st}` : o.st].filter(Boolean).join(' · ')}
              {o.prop ? <CopyButton value={[o.prop, o.co ? `${countyName(o.co, o.st)}, ${o.st}` : o.st].filter(Boolean).join(', ')} what="address" /> : null}
            </span>
          </span>
        }
        more={
          srv && !viewOnly
            ? [
                ...(mayReopen(srv.code) ? [{ label: 'Reopen', refused: writing ? 'Another change is being saved.' : reopenOff, onSelect: server.openReopen }] : []),
                {
                  label: 'Cancel order',
                  danger: true,
                  refused: writing ? 'Another change is being saved.' : blockedBy(cancelOff, o.stt === 'canc' && 'This order is already cancelled.', !mayCancel(srv.code, wireStatuses) && 'This order is locked or finished, so it cannot be cancelled.').why ?? null,
                  onSelect: server.openCancel,
                },
              ]
            : undefined
        }
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/commitment', search: { order: o.id } })}>
              Report
            </Btn>
            {viewOnly ? null : srv ? (
              <>
                <Btn busy={writing} {...blockedBy(moveOff, !serverMoves.length && 'This order has no status it can move to.')} onClick={server.openMove}>
                  Move
                </Btn>
              </>
            ) : can('all') && moves.keys.some((k) => k !== o.stt) ? (
              <RowActions
                name={o.id}
                trigger={<Btn variant="outline">Move</Btn>}
                actions={moves.keys.filter((k) => k !== o.stt).map((k) => ({ label: st(k), danger: k === 'canc', onSelect: () => isStatus(k) && flows.field('stt', k) }))}
              />
            ) : null}
            {assignButton}
            {finishButton}
          </>
        }
      />

      {viewOnly ? (
        <Banner tone="info" title="View only" margin="0 0 12px">
          You are not on this order, so you can follow it here but not change it. Your own work is under My work.
        </Banner>
      ) : null}
      <StepLine o={o} statuses={statuses} />
      <WorkingLine o={o} />
      <OrderSummary o={o} statuses={statuses} pricing={can('pricing')} />

        <div className="min-w-0">
          <TabPicker tabs={shownTabs} value={tab} onChange={setTab} />
          <div className="max-[639px]:[&>div>[role=tablist]]:hidden">
          <Tabs tabs={shownTabs.map((t): Tab | [Tab, number | null] => (t === 'Notes' && w.notes.length ? [t, w.notes.length] : t === 'Assignment' && gaps ? [t, gaps] : t))} value={tab} onChange={setTab}>
            {tab === 'Details' || tab === 'Assignment' ? <Fault text={fault} /> : null}
            {tab === 'Details' && srv ? <ServerOrderEdit srv={srv} order={o.id} /> : null}
            {tab === 'Details' ? (
              <OrderDetailsTab
                o={o}
                parties={partiesOf(base, w)}
                plan={plan}
                pricing={can('pricing')}
                statusKeys={moves.keys}
                mayMove={can('all')}
                mayOpenCompany={mayOpenCompany}
                navigate={navigate}
                field={flows.field}
                locks={srv ? { header: SERVER_NOTE, findings: SERVER_NOTE } : { header: headerRefusal(me), findings: stageWorkRefusal(me, o.id, FINDINGS_WORK), product: billedRefusal(o.id) }}
                statusNote={moveOff ?? (srv && !serverMoves.length ? `${o.id} has nowhere to move from ${st(o.stt)}.` : null)}
              />
            ) : null}

            {tab === 'Assignment' && srv ? <ServerAssignmentTab srv={srv} order={o.id} mayAssign={refusal(me, 'assign', 'Assigning work')} /> : null}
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

            {tab === 'Costs' && srv ? <ServerCostsTab uuid={srv.uuid} order={o.id} fee={srv.feeText} /> : null}
            {tab === 'Costs' && !srv ? <OrderCostsTab costs={w.costs} fee={o.fee} costTotal={costTotal} onAdd={flows.openCost} /> : null}

            {tab === 'History' ? (
              <OrderHistoryTab
                rows={srv ? (detail.history ?? []) : historyRows(base, w.events)}
                problem={srv && detail.failed ? 'The history could not be read from the server. Reload to try again.' : null}
              />
            ) : null}

            {tab === 'Notes' && srv ? <ServerNotesTab uuid={srv.uuid} order={o.id} locked={viewOnly ? 'You are not on this order, so you cannot add notes to it.' : null} /> : null}
            {tab === 'Notes' && !srv ? (
              <>
                <Fault text={noteFault} />
                <OrderNotesTab note={note} notes={w.notes} onNote={setNote} onPost={postNote} locked={stageWorkRefusal(me, o.id, NOTE_WORK)} />
              </>
            ) : null}

            {tab === 'County links' ? <OrderCountyLinksTab co={o.co} st={o.st} county={county} navigate={navigate} /> : null}
          </Tabs>
          </div>
        </div>
    </>
  )
}

export default function OrderDetail() {
  const { orderId } = useParams({ from: '/orders/$orderId' })
  const navigate = useGo()
  const { me } = useSession()
  const stageName = useStageName()
  useOrderState()
  const book = useOrderBook()
  const base = orderById(orderId)
  const lookup = useOrderByNumber(orderId, book.server && !base && !book.loading)

  if (!base && book.server && (book.loading || lookup.loading)) {
    return <Note top={12}>Loading the order from the server.</Note>
  }
  if (!base) return <NotFoundRecord what="order" backTo="/orders" backLabel="Orders" search={lastOrdersView()} />

  const o = orderAsEdited(base, workingOn(base.id))
  if (!mayOpenOrder(me, o)) {
    const at = o.done ? null : curStageOf(o)
    const holder = at && o.a[at] ? `${whoName(o.a[at])} (${stageName(at)})` : null
    return <NotYourOrder who={me.n} orderId={o.id} holder={holder} stage={at ? stageName(at) : null} onBack={() => navigate({ to: '/mywork' })} />
  }
  return <OrderView base={base} />
}
