import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useShortcuts, type ShortcutKeys } from '@/shared/hooks/useShortcuts'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Due, Status } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { Track } from '@/shared/ui/Track'
import { useUi } from '@/shared/ui/UiProvider'
import { DocDock } from '@/shared/ui/DocDock'
import { blockedBy } from '@/shared/lib/buttonProps'
import { docsKept, type Target } from '@/shared/lib/docView'
import { cn } from '@/shared/lib/cn'
import { TZ, TZ2, fmtDT, toIst } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderDocuments } from '@/domain/intake/useDocuments'
import { curStageOf } from '@/domain/assignment/sla'
import { useStageName } from '@/domain/company/naming'
import { countyName } from '@/domain/counties/counties'
import { OrderSummary } from './OrderSummary'
import { withOf } from '@/features/production/orders/orderRows'
import { now, wallNow } from '@/shared/lib/clock'
import { useServerMyWork } from '@/domain/assignment/useAssignmentServer'
import { nextNumber, summarise } from '@/domain/assignment/serverQueue'
import { myQueue } from '@/domain/orders/ordersFilter'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { mayCancel, mayReopen } from '@/domain/orders/orderMoves'
import { useOrderBook } from '@/domain/orders/orderBook'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { addNote } from '@/domain/orders/orderWrites'
import { etWall } from '@/domain/orders/orders.map'
import { maySeeOrder, orderAsEdited, orderById, useOrderState, workingOn } from '@/domain/orders/orders'
import { useOrderPageWrites } from '@/domain/orders/useOrderPage'
import { hereOf, stageNameOf } from '@/domain/orders/stepView'
import { useOrderByNumber, useOrderWritesPending } from '@/domain/orders/useOrdersServer'
import { useStaff, whoName } from '@/domain/people/roster'
import type { Order } from '@/data/types'
import type { WireStageCode } from '@/domain/assignment/assignment.api'
import { lastOrdersView } from '@/features/production/orders/ordersView'
import { ChargeForm } from './CostForm'
import { OrderActivity } from './OrderActivity'
import { OrderCharges } from './OrderCharges'
import { CountyLinks } from './OrderSections'
import { OrderDetails } from './OrderDetails'
import { ReadThisFirst } from './ReadThisFirst'
import { StageBoard } from './StageBoard'
import { boardStageOf, spotsOf, type BoardStage } from './orderForm'
import { OrderHead } from './OrderHead'
import { DiscussButton, ThreadLine } from './OrderThread'
import { NotYourOrder } from './OrderUnavailable'
import { ServerOrderEdit } from './ServerOrderEdit'
import { SeedStagePick, ServerStagePick } from './StagePick'
import { PassedPanel, WorkPanel, isWhereItIs } from './WorkPanel'
import { focusPart } from './focusPart'
import { sectionOf } from './orderView'
import { useOrderFlows } from './useOrderFlows'
import { useOrderView } from './useOrderView'
import { useServerAssign } from './useServerAssign'
import { useServerMoves } from './useServerMoves'

function OrderKeys(keys: ShortcutKeys) {
  useShortcuts(keys)
  return null
}

const press = (selector: string) => document.querySelector<HTMLElement>(selector)?.click()

function OrderView({ base }: { base: Order }) {
  const v = useOrderView(base)
  const { o, srv, act } = v
  const real = o.srv
  const { me, can } = useSession()
  const everyone = useStaff()
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const flows = useOrderFlows({ o, w: workingOn(base.id), refuse })
  const server = useServerMoves(real ? { ...o, srv } : undefined)
  const assigner = useServerAssign(real, o.id)
  const pageWrites = useOrderPageWrites(real?.uuid ?? '')
  const pending = useOrderWritesPending()
  const queue = useOrdersList(useMemo(() => viewQuery('mine-now', { limit: 100 }), []), { queue: false, grows: false, filtered: false, skip: !!real }).rows
  const myWork = useServerMyWork()
  const [passed, setPassed] = useState<{ order: string; line: string } | null>(null)
  const tab = useSearch({ from: '/orders/$orderId' }).tab
  const docs = useOrderDocuments(o)
  const spots = useMemo(() => (docs.form ? spotsOf(docs.form) : []), [docs.form])
  const [target, setTarget] = useState<Target | null>(null)
  const [lit, setLit] = useState<string | null>(null)
  const [shown, setShown] = useState(() => !docsKept(me.id).closed && matchMedia('(min-width: 1280px)').matches)
  const [seeAs, setSeeAs] = useState<{ order: string; stage: BoardStage } | null>(null)
  const stage = seeAs?.order === o.id ? seeAs.stage : boardStageOf(hereOf(srv, v.waits.map((s) => s.code)))
  const point = (t: Target | null, show?: boolean) => {
    setTarget(t)
    if (show) setShown(true)
  }
  const docked = shown && !!docs.set

  useEffect(() => {
    const id = sectionOf(tab)
    if (id) focusPart(id, true)
  }, [tab])

  const folded = !v.reading && isWhereItIs(v.step.kind) && passed?.order !== o.id
  const closed = !!o.done || o.stt === 'canc' || srv.code === 'canceled'
  const mayAssign = (real ? !assigner.locked : can('assign')) && !closed
  const pickStage = (key: string) =>
    openModal({
      title: `Who does ${v.title(key)} on ${o.id}`,
      body: real ? (
        <ServerStagePick stage={key as WireStageCode} label={v.title(key)} people={assigner.people} held={srv.stages.find((s) => s.stage === key)?.assignee ?? null} onPlace={async (id) => {
          const refused = await assigner.place(key as WireStageCode, srv.stages.find((s) => s.stage === key)?.assignee ?? null, id)
          if (!refused) closeModal()
          return refused
        }} />
      ) : (
        <SeedStagePick stage={stageNameOf(key)} assign={o.a} everyone={everyone} onPick={(id) => {
          closeModal()
          flows.setStage(stageNameOf(key), id)
        }} />
      ),
    })
  const panelAssigns = v.step.actions.some((a) => a.key === 'assign')
  const rail = v.rail.map((s, i) => {
    const row = srv.stages[i]
    const inPanel = panelAssigns && row?.stage === v.step.stage
    return mayAssign && row && row.status !== 'finished' && !inPanel ? { ...s, ...(s.who || s.meta !== 'Nobody yet' ? {} : { meta: undefined }), onPick: () => pickStage(row.stage) } : s
  })
  const open = srv.stages.filter((s) => s.status !== 'finished' && !s.assignee).length > 1
  const assignAll = () => (real ? void assigner.assignAll().then(refuse) : flows.assignAll())

  const openNext = () => {
    if (!next) return toast({ title: 'Nothing else is waiting in your queue', text: 'Every other stage given to you today is finished.', tone: 'info' })
    navigate({ to: '/orders/$orderId', params: { orderId: next.id } })
  }

  const addCharge = () =>
    real
      ? openModal({
          title: `Add a charge to ${o.id}`,
          body: <ChargeForm onCancel={closeModal} onSubmit={async (body) => {
            const refused = await pageWrites.addCost(body)
            if (!refused) {
              closeModal()
              toast({ title: 'Charge added', rec: o.id })
            }
            return refused
          }} />,
        })
      : flows.openCost()

  const postNote = async (text: string) => {
    if (real) return pageWrites.addNote(text)
    const refused = addNote(me, o.id, text)
    if (!refused) toast({ title: 'Note added', rec: o.id })
    return refused
  }

  const when = (at: Date) => `${fmtDT(at)} ${TZ}`
  const whenIst = (at: Date) => `${fmtDT(toIst(at))} ${TZ2}`
  const nextId = real ? nextNumber(summarise(myWork.data?.items ?? [], wallNow()).open, o.id) : nextNumber(myQueue(queue, me.id).map((i) => ({ number: i.o.id })), o.id)
  const next = nextId ? { id: nextId } : null
  const passedLine = (key: string) =>
    key === 'mark-sent' ? 'Marked sent to the client.' : v.next ? `Passed on to ${v.next.title}. ${v.next.who ? `${v.next.who} has it now.` : 'Nobody holds it yet, so a lead assigns it.'}` : 'Passed on.'

  const meta = (
    <>
      {folded ? <Status code={o.stt} /> : null}
      {o.prop ? (
        <span className="inline-flex items-center gap-1 font-mono">
          {o.id}
          <CopyButton value={o.id} what="order number" />
        </span>
      ) : null}
      <span>{[v.place, o.cl, o.pr].filter(Boolean).join(' · ')}</span>
    </>
  )

  const work = v.reading ? (
    <Card id="work" padded>
      <Loading>
        <SkeletonLines lines={2} />
      </Loading>
    </Card>
  ) : (
    <WorkPanel
      inline={folded}
      lead={meta}
      key={`${o.id}:${v.step.stage ?? ''}:${v.step.kind}`}
      o={o}
      step={v.step}
      title={v.title}
      scale={v.scale}
      defectAt={v.defectAt}
      worker={v.worker}
      next={v.next}
      returned={v.returned}
      choices={v.choices}
      waits={v.waits}
      wait={{ reason: v.wait.reason, setBy: v.wait.by ? `${v.wait.by}${v.wait.at ? ` · ${whenIst(v.wait.at)}` : ''}` : null, backTo: v.wait.backTo }}
      onAssign={() => v.step.stage && pickStage(v.step.stage)}
      onReopen={server.openReopen}
      onPassed={(key) => setPassed({ order: o.id, line: passedLine(key) })}
    />
  )

  return (
    <>
      <OrderKeys {...(!act || o.srv ? { n: openNext } : { n: openNext, f: () => press('#work [data-primary]'), r: () => document.querySelector<HTMLElement>('#work [role="radio"]')?.focus() })} />
      <OrderHead
        id={o.id}
        title={o.prop || o.id}
        copy={o.prop ? 'address' : 'order number'}
        due={<Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" inline pausedAt={real?.pausedIso ? etWall(real.pausedIso) : null} />}
        report={
          <>
            <span className="contents max-[820px]:hidden">
              <Btn
                variant="outline"
                size="sm"
                aria-pressed={docked}
                aria-keyshortcuts="o"
                {...blockedBy(!docs.set && (docs.failed ? 'The client documents could not be read from the server. Reload to try again.' : docs.form ? 'This order was typed in by hand, so there is no client form.' : 'The client documents are still loading.'))}
                onClick={() => setShown(!shown)}
              >
                Order form
                <kbd aria-hidden="true" className="tf-kbd ml-1 border-current text-current opacity-80 pointer-coarse:hidden">
                  O
                </kbd>
              </Btn>
            </span>
            {!docs.set && (docs.failed || docs.form) ? <span className="text-13 text-ink2 min-[821px]:hidden">{docs.failed ? 'The client documents could not be read from the server. Reload to try again.' : 'No client form: typed in by hand.'}</span> : null}
            <DiscussButton orderId={real?.uuid} />
            {act ? (
              <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/commitment', search: { order: o.id } })}>
                Commitment report
              </Btn>
            ) : null}
          </>
        }
        meta={meta}
        work={folded ? work : undefined}
        more={[
          ...(act ? [{ label: 'Add a charge', refused: v.charges.note ?? v.charges.addOff, onSelect: addCharge }] : []),
          { label: `Open ${o.co ? countyName(o.co, o.st) : 'county'} links`, onSelect: () => void requestAnimationFrame(() => focusPart('links', true)) },
          ...(real && act
            ? [
                ...(mayReopen(real.code) ? [{ label: 'Reopen', refused: pending ? 'Another change is being saved.' : server.reopenOff, onSelect: server.openReopen }] : []),
                ...(mayCancel(real.code, server.wireStatuses) ? [{ label: 'Cancel order', danger: true, refused: pending ? 'Another change is being saved.' : server.cancelOff, onSelect: server.openCancel }] : []),
              ]
            : []),
        ]}
      />
      <Fault text={fault} />
      {act || v.reading ? null : <Banner tone="info" margin="0 0 12px" title="You can view this order. Only the people on it can change it." />}
      <DocDock set={docs.set} target={target} spots={spots} onPoint={setLit} open={shown} onOpen={setShown} popOut={`/orders/${o.id}/form`}>
        <div className="@container grid gap-3">
          <OrderSummary o={o} place={v.place} who={withOf(o, now(), whoName).who} onEdit={act ? () => focusPart('rail', true) : null} />
          {docs.form ? (
            <>
              <ReadThisFirst order={o} form={docs.form} set={docs.set} stage={stage} lit={lit} onPoint={point} />
              <StageBoard orderId={o.id} form={docs.form} set={docs.set} stage={stage} county={v.county} lit={lit} onSee={(to) => setSeeAs({ order: o.id, stage: to })} onPoint={point} />
            </>
          ) : null}
          {passed?.order === o.id ? (
            <PassedPanel
              line={passed.line}
              next={next?.id ?? null}
              onNext={openNext}
              onBack={() => navigate({ to: '/mywork' })}
            />
          ) : folded ? null : (
            work
          )}
          <Card id="rail">
            <CardHead
              title={`Stages · ${v.facts.promise}`}
              actions={
                mayAssign && open ? (
                  <Btn size="sm" variant="outline" onClick={assignAll}>
                    Assign all
                  </Btn>
                ) : null
              }
            />
            <CardBody>
              <Track label="Order progress" end="Sent" steps={rail} />
            </CardBody>
          </Card>
          <div className={cn('grid items-start gap-3', !docked && '@min-[50rem]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]')}>
            <OrderActivity
              {...v.feed}
              when={when}
              busy={pending}
              postOff={v.noteOff}
              readOnly={!act}
              onPost={postNote}
              removable={(id) => act && !!real && v.feed.notes.some((n) => n.id === id && n.mine)}
              onRemove={(id) => void pageWrites.removeNote(id).then(refuse)}
              thread={<ThreadLine orderId={real?.uuid} />}
            />
            <div className="grid min-w-0 gap-3">
              <OrderCharges
                rows={v.charges.costs.map((c) => ({ ...c, when: when(c.at) }))}
                total={v.charges.total}
                fee={v.charges.fee}
                note={v.charges.note}
                addOff={v.charges.addOff}
                onAdd={addCharge}
              />
              {real ? <ServerOrderEdit srv={real} order={o.id} /> : null}
              <CountyLinks county={v.county} place={v.place} />
            </div>
          </div>
          {docs.form ? <OrderDetails form={docs.form} set={docs.set} lit={lit} onPoint={point} /> : null}
        </div>
      </DocDock>
      <div aria-hidden className="h-20 min-[640px]:hidden" />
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
  const lookup = useOrderByNumber(orderId, book.server && !base)

  if (!base && book.server && lookup.loading) {
    return <Note top={12}>Loading the order from the server.</Note>
  }
  if (!base) return <NotFoundRecord what="order" backTo="/orders" backLabel="Orders" search={lastOrdersView()} />

  const o = orderAsEdited(base, workingOn(base.id))
  if (!maySeeOrder(me, o)) {
    const at = o.done ? null : curStageOf(o)
    const holder = at && o.a[at] ? `${whoName(o.a[at])} (${stageName(at)})` : null
    return <NotYourOrder who={me.n} orderId={o.id} holder={holder} stage={at ? stageName(at) : null} onBack={() => navigate({ to: '/mywork' })} />
  }
  return <OrderView base={base} />
}
