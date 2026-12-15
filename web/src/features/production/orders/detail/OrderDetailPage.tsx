import { useEffect, useMemo, useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useShortcuts, type ShortcutKeys } from '@/shared/hooks/useShortcuts'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Tabs } from '@/shared/ui/Tabs'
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
import { useVariant } from '@/shared/lib/appearance'
import { docsKept, type Target } from '@/shared/lib/docView'
import { TZ, TZ2, fmtDT, toIst } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderDocuments } from '@/domain/intake/useDocuments'
import { curStageOf } from '@/domain/assignment/sla'
import { useStageName } from '@/domain/company/naming'
import { wallNow } from '@/shared/lib/clock'
import { useServerMyWork } from '@/domain/assignment/useAssignmentServer'
import { useGiveOutModal } from '@/shared/editors/GiveOut'
import { nextNumber, summarise } from '@/domain/assignment/serverQueue'
import { myQueue } from '@/domain/orders/ordersFilter'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { mayCancel, mayReopen } from '@/domain/orders/orderMoves'
import { useOrderBook } from '@/domain/orders/orderBook'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { addNote, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { etWall } from '@/domain/orders/orders.map'
import { docsOf, maySeeOrder, orderAsEdited, orderById, partiesOf, useOrderState, workingOn } from '@/domain/orders/orders'
import { countyName } from '@/domain/counties/counties'
import { useClients } from '@/domain/company/clients'
import { useOrderPageWrites } from '@/domain/orders/useOrderPage'
import { stageNameOf } from '@/domain/orders/stepView'
import { useOrderByNumber, useOrderWritesPending } from '@/domain/orders/useOrdersServer'
import { useStaff, whoName } from '@/domain/people/roster'
import type { Order } from '@/data/types'
import type { WireStageCode } from '@/domain/assignment/assignment.api'
import { lastOrdersView } from '@/features/production/orders/ordersView'
import { ChargeForm } from './CostForm'
import { OrderActivity } from './OrderActivity'
import { OrderCharges } from './OrderCharges'
import { CountyLinks, MailHistory } from './OrderSections'
import { OrderDetails } from './OrderDetails'
import { DetailsTab } from './DetailsTab'
import { detailValues, shown } from './detailsForm'
import { spotsOf } from './orderForm'
import { DocumentsTab, PricingTab, QualityTab } from './RecordTabs'
import { DiscussButton, ThreadLine } from './OrderThread'
import { focusPart } from './focusPart'
import { OrderHead } from './OrderHead'
import { NotYourOrder } from './OrderUnavailable'
import { ServerOrderDetails } from './ServerOrderEdit'
import { SeedStagePick, ServerStagePick } from './StagePick'
import { PassedPanel, WorkPanel, isWhereItIs } from './WorkPanel'
import { ORDER_TABS, sectionOf, tabOf, type OrderTab } from './orderView'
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
  const pricing = can('pricing')
  const asked = useSearch({ from: '/orders/$orderId' }).tab
  const tab = tabOf(asked, pricing)
  const reference = useVariant() === 'reference'
  const setTab = (t: OrderTab) => navigate({ to: '/orders/$orderId', params: { orderId: o.id }, search: t === 'Details' ? {} : { tab: t }, replace: true })
  const clients = useClients()
  const docs = useOrderDocuments(o)
  const spots = useMemo(() => (docs.form ? spotsOf(docs.form) : []), [docs.form])
  const [target, setTarget] = useState<Target | null>(null)
  const [lit, setLit] = useState<string | null>(null)
  const [docShown, setShown] = useState(() => !docsKept(me.id).closed && matchMedia('(min-width: 1280px)').matches)
  const point = (t: Target | null, show?: boolean) => {
    setTarget(t)
    if (show) setShown(true)
  }
  const shownDoc = docShown
  const docked = shownDoc && !!docs.set

  useEffect(() => {
    if (reference) return
    const id = sectionOf(asked)
    if (id) focusPart(id, true)
  }, [asked, reference])

  const folded = !v.reading && isWhereItIs(v.step.kind) && passed?.order !== o.id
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
  const closed = !!o.done || o.stt === 'canc' || srv.code === 'canceled'
  const mayAssign = (real ? !assigner.locked : can('assign')) && !closed
  const panelAssigns = v.step.actions.some((a) => a.key === 'assign')
  const rail = v.rail.map((s, i) => {
    const row = srv.stages[i]
    const inPanel = panelAssigns && row?.stage === v.step.stage
    return mayAssign && row && row.status !== 'finished' && !inPanel ? { ...s, ...(s.who || s.meta !== 'Nobody yet' ? {} : { meta: undefined }), onPick: () => pickStage(row.stage) } : s
  })
  const open = srv.stages.filter((s) => s.status !== 'finished' && !s.assignee).length > 1
  const assignAll = () => (real ? void assigner.assignAll().then(refuse) : flows.assignAll())
  const giveOut = useGiveOutModal()
  const waits = !!real?.giveOut && !closed

  const railActions = (
    <>
      {mayAssign && waits && real ? (
        <Btn size="sm" onClick={() => giveOut([real.uuid])}>
          Give out
        </Btn>
      ) : null}
      {mayAssign && open ? (
        <Btn size="sm" variant="outline" onClick={assignAll}>
          Assign all
        </Btn>
      ) : null}
    </>
  )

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
  const form = docs.form
  const parties = partiesOf(o)
  const before = detailValues(o.pr, { ...parties, legal: parties.legal || (form?.legal_description ?? ''), parcel: parties.parcel || (form?.parcel ?? '') })
  const current = srv.stages.find((s) => s.status !== 'finished')
  const facts = {
    clientFull: shown(clients.find((c) => c.n === o.cl)?.dn),
    county: o.co ? countyName(o.co, o.st) : null,
    fee: v.charges.fee?.fee ?? null,
    copyCost: v.charges.total,
    assignedTo: current ? (current.assigneeName ?? (current.assignee ? whoName(current.assignee) : null)) : null,
    department: current ? v.title(current.stage) : null,
    received: when(o.recv),
    sellers: form?.sellers.length ? form.sellers.join(', ') : shown(o.seller),
    lender: shown(form?.lender),
    instructions: form?.instructions.length ? form.instructions.map((i) => i.text).join(' ') : shown(o.instr),
  }
  const whenIst = (at: Date) => `${fmtDT(toIst(at))} ${TZ2}`
  const nextId = real ? nextNumber(summarise(myWork.data?.items ?? [], wallNow()).open, o.id) : nextNumber(myQueue(queue, me.id).map((i) => ({ number: i.o.id })), o.id)
  const next = nextId ? { id: nextId } : null
  const passedLine = (key: string) =>
    key === 'mark-sent' ? 'Marked sent to the client.' : v.next ? `Passed on to ${v.next.title}. ${v.next.who ? `${v.next.who} has it now.` : 'Nobody holds it yet, so a lead assigns it.'}` : 'Passed on.'

  const meta = (
    <>
      {folded ? <Status code={o.stt} /> : null}
      {o.prop ? (
        <span className="inline-flex items-center gap-1">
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
                variant={reference ? 'secondary' : 'outline'}
                size="sm"
                className={reference ? 'bg-hue-violet-text text-card hover:bg-hue-violet-solid' : undefined}
                aria-pressed={docked}
                aria-keyshortcuts="o"
                {...blockedBy(!docs.set && (docs.failed ? 'The client documents could not be read from the server. Reload to try again.' : docs.form ? 'This order was typed in by hand, so there is no client form.' : 'The client documents are still loading.'))}
                onClick={() => setShown(!shownDoc)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="mr-1.5 shrink-0">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m3 7 9 6 9-6" />
                </svg>
                Order form
                <kbd aria-hidden="true" className="tf-kbd ml-1 border-current text-current opacity-90 pointer-coarse:hidden">
                  O
                </kbd>
              </Btn>
            </span>
            {!docs.set && (docs.failed || docs.form) ? <span className="text-13 text-ink2 min-[821px]:hidden">{docs.failed ? 'The client documents could not be read from the server. Reload to try again.' : 'No client form: typed in by hand.'}</span> : null}
            {reference ? <DiscussButton orderId={real?.uuid} /> : null}
          </>
        }
        meta={meta}
        work={folded ? work : undefined}
        more={[
          ...(act ? [{ label: 'Add a charge', refused: v.charges.note ?? v.charges.addOff, onSelect: addCharge }] : []),
          ...(act ? [{ label: 'Commitment report', onSelect: () => navigate({ to: '/commitment', search: { order: o.id } }) }] : []),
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
      {reference ? (
        <DocDock set={docs.set} target={target} spots={spots} onPoint={setLit} open={shownDoc} onOpen={setShown} popOut={`/orders/${o.id}/form`}>
          <div className="@container grid content-start gap-3">
            {passed?.order === o.id ? <PassedPanel line={passed.line} next={next?.id ?? null} onNext={openNext} onBack={() => navigate({ to: '/mywork' })} /> : folded ? null : work}
            <Tabs<OrderTab>
              tabs={ORDER_TABS.filter((t) => t !== 'Pricing' || pricing).map((t): OrderTab | [OrderTab, number | null] =>
                t === 'Notes' ? [t, v.feed.notes.length || null] : t === 'Credit Card' ? [t, v.charges.costs.length || null] : t === 'Documents' && !real ? [t, docsOf(o.id).length || null] : t,
              )}
              value={tab}
              onChange={setTab}
            >
              {tab === 'Details' ? (
                <DetailsTab
                  key={JSON.stringify(before)}
                  o={o}
                  me={me}
                  server={!!real}
                  before={before}
                  facts={facts}
                  onRefuse={refuse}
                  onNote={postNote}
                  onSaved={(id) => toast({ title: 'Order saved', rec: id })}
                  serverEdit={real ? <ServerOrderDetails srv={real} order={o.id} form={docs.form} place={v.place} set={docs.set} failed={docs.failed} lit={lit} onPoint={point} /> : docs.form ? <OrderDetails id="read" form={docs.form} detail={null} place={v.place} set={docs.set} failed={docs.failed} lit={lit} onPoint={point} edit={null} /> : null}
                  assignments={
                    <Card id="rail">
                      <CardHead
                        title={`Assignments · ${waits ? 'Waiting to be given out' : v.facts.promise}`}
                        actions={railActions}
                      />
                      <CardBody>
                        <Track label="Order progress" steps={rail} circles />
                      </CardBody>
                    </Card>
                  }
                />
              ) : null}
              {tab === 'Pricing' ? <PricingTab fee={v.charges.fee} total={v.charges.total} /> : null}
              {tab === 'QC Rating' ? <QualityTab srv={srv} title={v.title} rated={v.rated} /> : null}
              {tab === 'Documents' ? <DocumentsTab me={me} orderId={o.id} docs={docsOf(o.id)} locked={stageWorkRefusal(me, o.id, 'adding or editing its documents')} server={!!real} onRefuse={refuse} /> : null}
              {tab === 'Credit Card' ? <OrderCharges rows={v.charges.costs.map((c) => ({ ...c, when: when(c.at) }))} total={v.charges.total} fee={v.charges.fee} note={v.charges.note} addOff={v.charges.addOff} onAdd={addCharge} /> : null}
              {tab === 'History' || tab === 'Notes' ? (
                <OrderActivity
                  key={tab}
                  mode={tab === 'Notes' ? 'notes' : 'history'}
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
              ) : null}
              {tab === 'History' && docs.history.length ? <MailHistory events={docs.history} /> : null}
              {tab === 'County Links' ? <CountyLinks county={v.county} place={v.place} /> : null}
            </Tabs>
          </div>
        </DocDock>
      ) : (
        <DocDock set={docs.set} target={target} spots={spots} onPoint={setLit} open={shownDoc} onOpen={setShown} popOut={`/orders/${o.id}/form`}>
          <div className="@container grid content-start gap-3">
            {passed?.order === o.id ? <PassedPanel line={passed.line} next={next?.id ?? null} onNext={openNext} onBack={() => navigate({ to: '/mywork' })} /> : folded ? null : work}
            <Card id="rail" collapsible defaultOpen={false}>
              <CardHead
                title={`Stages · ${waits ? 'Waiting to be given out' : v.facts.promise}`}
                actions={railActions}
              />
              <CardBody>
                <Track label="Order progress" end="Sent" steps={rail} />
              </CardBody>
            </Card>
            {real ? (
              <ServerOrderDetails srv={real} order={o.id} form={docs.form} place={v.place} set={docs.set} failed={docs.failed} lit={lit} onPoint={point} />
            ) : docs.form ? (
              <OrderDetails form={docs.form} detail={null} place={v.place} set={docs.set} failed={docs.failed} lit={lit} onPoint={point} edit={null} />
            ) : null}
            <div className="grid items-start gap-3">
              <OrderActivity {...v.feed} when={when} busy={pending} postOff={v.noteOff} readOnly={!act} onPost={postNote} removable={(id) => act && !!real && v.feed.notes.some((n) => n.id === id && n.mine)} onRemove={(id) => void pageWrites.removeNote(id).then(refuse)} />
              <CountyLinks county={v.county} place={v.place} />
              <OrderCharges rows={v.charges.costs.map((c) => ({ ...c, when: when(c.at) }))} total={v.charges.total} fee={v.charges.fee} note={v.charges.note} addOff={v.charges.addOff} onAdd={addCharge} />
              {docs.history.length ? <MailHistory events={docs.history} /> : null}
            </div>
          </div>
        </DocDock>
      )}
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
