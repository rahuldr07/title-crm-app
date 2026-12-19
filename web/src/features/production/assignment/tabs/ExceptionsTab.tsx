import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip, Due } from '@/shared/ui/Chip'
import { Empty, Banner } from '@/shared/ui/Banner'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { SecHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useSession } from '@/domain/auth/SessionProvider'
import { routeNeeds } from '@/domain/auth/permissions'
import type { AssignmentBoard, Exception } from '@/domain/assignment/engine'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { openExceptions, orderAsEdited, orderById, useOrderState } from '@/domain/orders/orders'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { setAssignee, setAssignments, targetBreach, targetBreaches, undoAssignment } from '@/domain/orders/orderWrites'
import { assignedToast } from '@/domain/orders/assignToast'
import { whoName, useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { fmtDT } from '@/shared/lib/format'
import { useVariant } from '@/shared/lib/appearance'
import { EXCLUSION, outsideCoverage } from '@/features/production/assignment/exceptions'
import { inUrgency, unplacedOrders, type Unplaced } from '@/domain/orders/unplaced'
import { useRules } from '@/domain/assignment/RulesProvider'
import { planAssignAll } from '@/domain/assignment/assignAll'
import { AssignAllList } from '@/features/production/assignment/AssignAllList'
import { now } from '@/shared/lib/clock'

export function ExceptionsTab({ board }: { board: AssignmentBoard }) {
  const navigate = useGo()
  const { can, me } = useSession()
  const everyone = useStaff()
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  const companyNeeds = routeNeeds('company')
  const mayOpenCompany = !companyNeeds || can(companyNeeds)
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  useOrderState()

  const { run } = board
  const exc = openExceptions()
  const book = useRules()

  const deptOut = run.deptOut

  const assign = (e: Exception, id: string) => {
    if (!id) return
    const order = orderById(e.o.id)
    const paired = wouldSelfReview(order ? orderAsEdited(order).a : (e.o.plan ?? {}), e.stage, id)
    if (paired) {
      openModal({
        title: 'That would be self-review',
        body: (
          <Note size="body">
            <b>{whoName(id)}</b> did the {stageName(paired)} on this order, and nobody checks their own work. Pick
            someone else from {stageName(e.stage)}.
          </Note>
        ),
        footer: <Btn onClick={closeModal}>Pick someone else</Btn>,
      })
      return
    }
    const give = (overTarget: boolean, reason?: string): string | null => {
      const refused = setAssignee(me, e.o.id, e.stage, id, reason ? { overTarget, reason } : { overTarget })
      if (refused) return refused
      const left = openExceptions().length
      toast(
        assignedToast(
          `${stageName(e.stage)} given to ${whoName(id)}`,
          e.o.id,
          left ? `${left} still need a person.` : 'Every stage is placed.',
          () => void refuse(undoAssignment(me, e.o.id, e.stage, id, null)),
        ),
      )
      return null
    }
    const over = targetBreach(e.o.id, e.stage, id)
    if (!over) {
      refuse(give(false))
      return
    }
    ask({
      intent: 'override',
      title: `${whoName(id)} is at their target`,
      body: over,
      reason: {
        label: `Why ${whoName(id)} takes this ${stageName(e.stage)}`,
        placeholder: 'For example: only they have worked this county this week',
      },
      confirm: `Give it to ${whoName(id)}`,
      cancel: 'Pick someone else',
      onConfirm: (why) => {
        const refused = give(true, why)
        if (refused) throw new Refusal(refused)
        refuse(null)
      },
    })
  }

  const assignAll = (u: Unplaced) => {
    if (!u.order) return
    const o = u.order
    const p = planAssignAll(o, o.a, book.rules)
    if (!p.open.length) return toast({ title: 'Every stage already has an owner', rec: o.id, tone: 'info' })
    const n = p.preview.filter((x) => x.person).length
    const over = targetBreaches(o.id, p.taken)
    ask({
      intent: over.length ? 'override' : 'check',
      title: over.length ? `Assign ${o.id}, past the daily target` : `Assign ${o.id}`,
      body: <AssignAllList orderId={o.id} plan={p} over={over} />,
      ...(over.length ? { reason: { label: 'Why these people go past their daily target', placeholder: 'For example: the order is due today and nobody else covers this county' } } : {}),
      confirm: over.length ? 'Assign past the target' : 'Assign these',
      cancel: 'Cancel',
      blocked: n ? undefined : 'Nobody is eligible for any of these stages, so there is nothing to assign.',
      onConfirm: (why) => {
        const refused = setAssignments(me, o.id, p.taken, over.length ? { overTarget: true, ...(why ? { reason: why } : {}) } : {})
        if (refused) throw new Refusal(refused)
        const left = unplacedOrders(openExceptions(), now()).filter((r) => r.startNow).length
        toast({ title: `${n} stage${n === 1 ? '' : 's'} assigned`, rec: o.id, text: left ? `${left} ${left === 1 ? 'order' : 'orders'} can still start with nobody on them.` : 'Every order that can start has a person.' })
      },
    })
  }

  const rows = inUrgency(unplacedOrders(exc, now()))
  const ready = rows.filter((r) => r.startNow)
  const later = rows.filter((r) => !r.startNow)
  const urgent = ready.filter((r) => r.urgent).length
  const peopleFor = (e: Exception) => everyone.filter((s) => s.dep.includes(e.stage) && s.active !== false).sort((a, b) => Number(outsideCoverage(e, a)) - Number(outsideCoverage(e, b)))

  const orderCell = (u: Unplaced) => ({ v: u.id, id: true, s: `${u.first.o.cl} · ${u.first.o.co ? `${u.first.o.co}, ${u.first.o.st}` : u.first.o.st}` })
  const dueCell = (u: Unplaced) => (u.order ? { sort: +u.order.due, raw: <Due bare at={u.order.due} sent={deliveryOf(u.order)} standing={standingOf(u.order)} zone="ET" /> } : { v: '' })
  const allButton = (u: Unplaced, label: string, variant: 'outline' | 'ghost') => (
    <Btn variant={variant} size="sm" onClick={() => assignAll(u)} aria-label={`${label} on ${u.id}`}>
      {label}
    </Btn>
  )

  return (
    <>
      <Fault text={fault} />
      <SecHead
        sub={exc.length ? `${ready.length} ${ready.length === 1 ? 'order can' : 'orders can'} start now with nobody on ${ready.length === 1 ? 'it' : 'them'}, the most urgent at the top.${later.length ? ` ${later.length} more ${later.length === 1 ? 'has' : 'have'} a later stage nobody is on, under Later.` : ''}` : null}
        actions={
          <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/settings/$section', params: { section: 'assignment' }, search: { tab: 'Rules' } })}>
            Change the rules
          </Btn>
        }
      />

      {deptOut.length ? (
        <Banner
          tone="warning"
          title={`${deptOut.map(stageName).join(' and ')} has nobody available today`}
          action={
            mayOpenCompany ? (
              <Btn
                variant="outline"
                size="sm"
                onClick={() => navigate({ to: '/settings/$section', params: { section: 'company' }, search: { tab: 'Departments' } })}
              >
                See departments
              </Btn>
            ) : undefined
          }
        >
          {deptOut.map((d) => {
            const members = everyone.filter((s) => s.dep.includes(d))
            return (
              <span key={d}>
                {members.map((s) => s.n).join(', ')} {members.every((s) => s.avail === 'leave') ? 'on leave' : 'off shift'}.{' '}
              </span>
            )
          })}
          Orders needing it today wait.
        </Banner>
      ) : null}

      {ready.length ? (
        <Card bottom="var(--space-3)">
          <CardHead
            title={reference ? 'Orders to assign' : 'Can start now'}
            actions={<Chip kind={urgent ? 'd' : 'r'}>{urgent ? `${urgent} cannot wait · ${ready.length} in all` : `${ready.length} order${ready.length === 1 ? '' : 's'}`}</Chip>}
          />
          <CardBody style={{ paddingBottom: 0 }}>
            <Note bottom={13}>The stage before is done, so the order sits until someone takes it. “Cannot wait” means its checkpoint is past or within 4 hours.</Note>
          </CardBody>
          <DataTable
            frame={false}
            noun="orders"
            min={reference ? 760 : 900}
            mobile="cards"
            cols={
              reference
                ? [
                    { l: 'Order', w: 130, f: 0, card: 'primary' },
                    { l: 'Property', w: 170, f: 0, card: 'secondary' },
                    { l: 'Stage', w: 120, f: 0, card: 'secondary' },
                    { l: 'Due (ET)', w: 140, f: 0, card: 'secondary' },
                    { l: 'Action', sort: false, card: 'secondary' },
                  ]
                : [
                    { l: 'Order', w: 150, f: 0, card: 'primary' },
                    { l: 'Due (ET)', w: 140, f: 0, card: 'secondary' },
                    { l: 'Checkpoint (ET)', w: 180, f: 0, card: 'secondary' },
                    { l: 'Give it to', sort: false, card: 'secondary' },
                  ]
            }
            rows={ready.map((u) => {
              const e = u.first
              const [why] = EXCLUSION[e.why]
              const order = orderCell(u)
              const checkpoint = u.by ? `${fmtDT(u.by)}, ${u.behind ? 'already behind it' : u.urgent ? 'within 4 hours' : `${stageName(e.stage)} done by then`}` : ''
              return {
                id: u.id,
                c: [
                  ...(reference
                    ? [
                        order,
                        { v: u.order?.prop || 'No address on file', s: u.first.o.co ? `${u.first.o.co}, ${u.first.o.st}` : u.first.o.st },
                        { v: stageName(e.stage), sort: stageName(e.stage), ...(checkpoint ? { s: `Checkpoint ${checkpoint}`, bad: u.behind } : {}) },
                        dueCell(u),
                      ]
                    : [
                        { ...order, s: u.order?.prop ? `${u.order.prop} · ${order.s}` : order.s },
                        dueCell(u),
                        u.by
                          ? { sort: +u.by, raw: <span className="tabular-nums whitespace-nowrap">{fmtDT(u.by)}</span>, s: u.behind ? 'already behind it' : u.urgent ? 'within 4 hours' : `${stageName(e.stage)} done by then`, bad: u.behind }
                          : { v: 'None' },
                      ]),
                  {
                    raw: (
                      <div className="grid min-w-0 max-w-104 gap-2">
                        <div className="text-13">
                          {reference ? null : (
                            <>
                              <b className="font-semibold">{stageName(e.stage)}</b> ·{' '}
                            </>
                          )}
                          {why}
                        </div>
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <div className={reference ? 'w-60 min-w-0 max-w-full' : 'w-72 min-w-0 max-w-full'}>
                            <PersonPicker
                              label={`Give ${u.id} ${stageName(e.stage)} to`}
                              stage={e.stage}
                              people={peopleFor(e)}
                              value=""
                              placeholder={`Choose for ${stageName(e.stage)}`}
                              onChange={(who) => assign(e, who)}
                              onOverTarget={(p) => assign(e, p.id)}
                              note={(p) => (outsideCoverage(e, p) ? 'Product not on their list' : undefined)}
                            />
                          </div>
                          {u.stages.length > 1 ? allButton(u, `Assign all ${u.stages.length}`, 'ghost') : null}
                        </div>
                      </div>
                    ),
                  },
                ],
              }
            })}
            emptyText="Every order that can start has a person."
          />
        </Card>
      ) : null}

      {later.length ? (
        <Card collapsible defaultOpen={false} bottom="var(--space-3)">
          <CardHead title={`Later · ${later.length} order${later.length === 1 ? '' : 's'}`} actions={<Chip kind="n">{later.reduce((n, u) => n + u.stages.length, 0)} stages</Chip>} />
          <CardBody style={{ paddingBottom: 0 }}>
            <Note bottom={13}>Someone is still on an earlier stage, so these cannot start yet. Nothing here needs you before then; give them out now only to plan ahead.</Note>
          </CardBody>
          <DataTable
            frame={false}
            noun="orders"
            min={760}
            mobile="cards"
           
            cols={[
              { l: 'Order', w: 150, f: 0, card: 'primary' },
              { l: 'Due (ET)', w: 140, f: 0, card: 'secondary' },
              { l: 'Stages with nobody', card: 'secondary', sort: false },
              { l: '', w: 140, f: 0, pin: 'end', sort: false },
            ]}
            rows={later.map((u) => ({
              id: u.id,
              c: [orderCell(u), dueCell(u), { v: u.stages.map((e) => stageName(e.stage)).join(', '), s: EXCLUSION[u.first.why][0] }, { raw: allButton(u, 'Assign all', 'outline') }],
            }))}
            emptyText="Nothing waits on an earlier stage."
          />
        </Card>
      ) : null}

      {exc.length ? null : (
        <Card>
          <Empty good title="Every stage has a person">
            New orders are given out as they arrive. Anything the rules cannot place shows up here.
          </Empty>
        </Card>
      )}
    </>
  )
}
