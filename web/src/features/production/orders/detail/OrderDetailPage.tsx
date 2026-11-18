import { useEffect, useState } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useShortcuts, type ShortcutKeys } from '@/shared/hooks/useShortcuts'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Due, Status } from '@/shared/ui/Chip'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Fault } from '@/shared/ui/Fault'
import { Note } from '@/shared/ui/Layout'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { Track } from '@/shared/ui/Track'
import { useUi } from '@/shared/ui/UiProvider'
import { fmtDT } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { refusal } from '@/domain/auth/permissions'
import { curStageOf } from '@/domain/assignment/sla'
import { useStageName } from '@/domain/company/naming'
import { nextInQueue, useQueue } from '@/domain/orders/dayLoad'
import { checkpointClock } from '@/domain/orders/nextStep'
import { mayCancel, mayReopen } from '@/domain/orders/orderMoves'
import { useOrderBook } from '@/domain/orders/orderBook'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { addNote, NOTE_WORK, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { etWall } from '@/domain/orders/orders.map'
import { mayOpenOrder, orderAsEdited, orderById, useOrderState, workingOn } from '@/domain/orders/orders'
import { useOrderPageWrites } from '@/domain/orders/useOrderPage'
import { useOrderByNumber, useOrderWritesPending } from '@/domain/orders/useOrdersServer'
import { useStaff, whoName } from '@/domain/people/roster'
import type { Order } from '@/data/types'
import type { WireStageCode } from '@/domain/assignment/assignment.api'
import { lastOrdersView } from '@/features/production/orders/ordersView'
import { CostForm } from './CostForm'
import { OrderActivity } from './OrderActivity'
import { OrderCharges } from './OrderCharges'
import { CountyLinks, FactCard } from './OrderSections'
import { NotYourOrder } from './OrderUnavailable'
import { ServerOrderEdit } from './ServerOrderEdit'
import { SeedStagePick, ServerStagePick } from './StagePick'
import { WorkPanel } from './WorkPanel'
import { sectionOf, stageNameOf } from './orderView'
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
  const { o, srv } = v
  const real = o.srv
  const { me, can, account } = useSession()
  const everyone = useStaff()
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const flows = useOrderFlows({ o, w: workingOn(base.id), refuse })
  const server = useServerMoves(real ? o : undefined)
  const assigner = useServerAssign(real, o.id)
  const pageWrites = useOrderPageWrites(real?.uuid ?? '')
  const pending = useOrderWritesPending()
  const queue = useQueue(me)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const tab = useSearch({ from: '/orders/$orderId' }).tab

  useEffect(() => {
    const id = sectionOf(tab)
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'start' })
  }, [tab])

  const mayAssign = real ? !assigner.locked : can('assign')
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
  const rail = v.rail.map((s, i) => {
    const row = srv.stages[i]
    return mayAssign && row && row.status !== 'finished' && !o.done ? { ...s, onPick: () => pickStage(row.stage) } : s
  })
  const open = srv.stages.some((s) => s.status !== 'finished' && !s.assignee)
  const assignAll = () => (real ? void assigner.assignAll().then(refuse) : flows.assignAll())

  const openNext = () => {
    const next = nextInQueue(queue, o.id)
    if (!next) return toast({ title: 'Nothing else is waiting in your queue', text: 'Every other stage given to you today is finished.', tone: 'info' })
    navigate({ to: '/orders/$orderId', params: { orderId: next.id } })
  }

  const addCharge = () =>
    real
      ? openModal({
          title: `Add a charge to ${o.id}`,
          body: <CostForm onCancel={closeModal} onSubmit={async (what, amount) => {
            const refused = await pageWrites.addCost(what.trim(), amount.toFixed(2), true)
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

  const address = o.prop ? [o.prop, v.place].filter(Boolean).join(', ') : v.place
  const when = (at: Date) => `${fmtDT(at)} ET`

  return (
    <>
      <OrderKeys {...(o.srv ? { n: openNext } : { n: openNext, f: () => press('#work [data-primary]'), r: () => document.querySelector<HTMLElement>('#work [role="radio"]')?.focus() })} />
      <PageHead
        band
        parent={{ to: '/orders', label: 'Orders', search: lastOrdersView() }}
        title={o.id}
        copy="order number"
        sub={
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status code={o.stt} />
            <span className="inline-flex items-center gap-1">
              {address}
              {o.prop ? <CopyButton value={address} what="address" /> : null}
            </span>
            <span>{[o.cl, o.pr].filter(Boolean).join(' · ')}</span>
          </span>
        }
        aside={<Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" both pausedAt={real?.pausedIso ? etWall(real.pausedIso) : null} />}
        actions={
          <Btn variant="outline" onClick={() => navigate({ to: '/commitment', search: { order: o.id } })}>
            Report
          </Btn>
        }
        more={
          real
            ? [
                ...(mayReopen(real.code) ? [{ label: 'Reopen', refused: pending ? 'Another change is being saved.' : server.reopenOff, onSelect: server.openReopen }] : []),
                ...(mayCancel(real.code, server.wireStatuses) ? [{ label: 'Cancel order', danger: true, refused: pending ? 'Another change is being saved.' : server.cancelOff, onSelect: server.openCancel }] : []),
              ]
            : undefined
        }
      />
      <Fault text={fault} />
      <Card id="rail" bottom={24}>
        <CardHead
          title="Stages"
          actions={
            mayAssign && open && !o.done ? (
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
      <div className="grid items-start gap-6 min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="grid min-w-0 gap-6">
          <WorkPanel
            key={`${o.id}:${v.step.stage ?? ''}:${v.step.kind}`}
            o={o}
            step={v.step}
            title={v.title}
            scale={v.scale}
            defectAt={v.defectAt}
            worker={v.worker}
            next={v.next}
            choices={v.choices}
            wait={{ reason: v.wait.reason, setBy: v.wait.by ? <>{v.wait.by}{v.wait.at ? <> · {when(v.wait.at)}</> : null}</> : null, backTo: v.wait.backTo }}
            slot={slot}
            onAssign={() => v.step.stage && pickStage(v.step.stage)}
            onReopen={server.openReopen}
          />
          <OrderActivity
            {...v.feed}
            when={when}
            busy={pending}
            postOff={real ? null : stageWorkRefusal(me, o.id, NOTE_WORK)}
            onPost={postNote}
            removable={(id) => !!real && v.feed.notes.some((n) => n.id === id && n.by === account?.name)}
            onRemove={(id) => void pageWrites.removeNote(id).then(refuse)}
          />
        </div>
        <div className="grid min-w-0 gap-6">
          <OrderCharges
            rows={v.charges.costs.map((c) => ({ ...c, when: when(c.at) }))}
            total={v.charges.total}
            fee={v.charges.fee}
            note={v.charges.unread}
            addOff={real ? null : refusal(me, 'pricing', 'Adding a charge to an order')}
            onAdd={addCharge}
          />
          {real ? <ServerOrderEdit srv={real} order={o.id} /> : null}
          <FactCard id="order" title="Order" rows={[...v.facts.order, ['Received', when(o.recv)]]} />
          <FactCard id="parties" title="Property and parties" rows={v.facts.parties} />
          <CountyLinks county={v.county} place={v.place} />
          <FactCard id="turnaround" title="Turnaround" rows={[['Promise', v.facts.promise], ...srv.stages.map((s): [string, string] => [v.title(s.stage), s.status === 'finished' ? 'Done' : s.checkpoint ? `By ${checkpointClock(s.checkpoint)}` : '—'])]} />
        </div>
      </div>
      <div ref={setSlot} />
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
