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
import { STAGES } from '@/data/org'
import { routeNeeds } from '@/domain/auth/permissions'
import type { AssignmentBoard, Exception } from '@/domain/assignment/engine'
import { wouldSelfReview } from '@/domain/assignment/narrow'
import { openExceptions, orderAsEdited, orderById, pipelineToday, useOrderState } from '@/domain/orders/orders'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { setAssignee, targetBreach, undoAssignment } from '@/domain/orders/orderWrites'
import { assignedToast } from '@/domain/orders/assignToast'
import { whoName, useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { Zone } from '@/shared/ui/Zone'
import { fmtDT } from '@/shared/lib/format'
import { EXCLUSION, byCause, byOrder, exceptionRows, outsideCoverage, type ExceptionRow } from '@/features/production/assignment/exceptions'

function stagesIn(list: readonly ExceptionRow[], name: (k: string) => string): string {
  const n = list.reduce<Record<string, number>>((acc, { e }) => ({ ...acc, [e.stage]: (acc[e.stage] ?? 0) + 1 }), {})
  return STAGES.filter((st) => n[st])
    .map((st) => `${name(st)} ×${n[st]}`)
    .join(', ')
}

export function ExceptionsTab({ board, onTab }: { board: AssignmentBoard; onTab: (t: 'Rules') => void }) {
  const navigate = useGo()
  const { can, me } = useSession()
  const everyone = useStaff()
  const stageName = useStageName()
  const companyNeeds = routeNeeds('company')
  const mayOpenCompany = !companyNeeds || can(companyNeeds)
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  useOrderState()

  const { run } = board
  const exc = openExceptions()
  const { orders } = pipelineToday()
  const ids = new Set(orders.map((o) => o.id))
  const onToday = exc.filter((e) => ids.has(e.o.id)).length
  const groups = byCause(exceptionRows(exc, everyone))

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

  return (
    <>
      <Fault text={fault} />
      <SecHead
        sub={exc.length ? `${onToday} from today, ${exc.length - onToday} from earlier days · earliest due first` : null}
        actions={
          <Btn variant="outline" size="sm" onClick={() => onTab('Rules')}>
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
                onClick={() => navigate({ to: '/company', search: { tab: 'Departments' } })}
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
                {members.map((s) => s.n).join(', ')} {members.every((s) => s.avail === 'leave') ? 'on leave' : 'unavailable'}.{' '}
              </span>
            )
          })}
          Orders needing it today wait.
        </Banner>
      ) : null}

      {groups.map(([why, list]) => {
        const [label, tone, remedy] = EXCLUSION[why]
        return (
          <Card key={why} bottom={13}>
            <CardHead
              title={label}
              actions={
                <Chip kind={tone === 'bad' ? 'd' : 'r'}>
                  {byOrder(list).length} order{byOrder(list).length === 1 ? '' : 's'} · {list.length} stage{list.length === 1 ? '' : 's'}
                </Chip>
              }
            />
            <CardBody style={{ paddingBottom: 0 }}>
              <Note bottom={13}>
                {stagesIn(list, stageName)}. {remedy}
              </Note>
            </CardBody>
            <DataTable
              frame={false}
              noun="orders"
              numbered
              min={940}
              mobile="cards"
              paged={byOrder(list).length > 25}
              cols={[
                { l: 'Order', w: 150, f: 0, card: 'primary' },
                { l: 'Due', w: 170, f: 0, card: 'secondary' },
                { l: 'First checkpoint', w: 190, f: 0, card: 'secondary' },
                { l: 'Product', w: 90, f: 0, hideBelow: 'lg' },
                { l: 'Stages to place', pin: 'end', sort: false },
              ]}
              rows={byOrder(list).map((rs) => {
                const [{ e, order }] = rs as [ExceptionRow, ...ExceptionRow[]]
                const first = rs.find((r) => r.by)
                return {
                  id: e.o.id,
                  c: [
                    { v: e.o.id, mono: true, s: `${e.o.cl} · ${e.o.co ? `${e.o.co}, ${e.o.st}` : e.o.st}` },
                    order ? { sort: +order.due, raw: <Due at={order.due} sent={deliveryOf(order)} standing={standingOf(order)} zone="ET" /> } : { v: '' },
                    first?.by
                      ? {
                          sort: +first.by,
                          raw: (
                            <span className="font-mono tabular-nums whitespace-nowrap">
                              {fmtDT(first.by)} <Zone z="ET" />
                            </span>
                          ),
                          s: rs.some((r) => r.behind) ? 'already behind it' : `${stageName(first.e.stage)} done by then`,
                          bad: rs.some((r) => r.behind),
                        }
                      : { v: 'None', s: 'an exception branch has no checkpoint' },
                    { v: e.o.pr },
                    {
                      raw: (
                        <div className="grid min-w-64 max-w-96 grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
                          {rs.map(({ e: x, people }) => (
                            <div key={x.stage} className="contents">
                              <div className="text-13 font-semibold">{stageName(x.stage)}</div>
                              <PersonPicker
                                label={`Assign ${x.o.id} ${stageName(x.stage)} manually`}
                                stage={x.stage}
                                people={people}
                                value=""
                                placeholder="Choose someone"
                                onChange={(who) => assign(x, who)}
                                onOverTarget={(p) => assign(x, p.id)}
                                note={(p) => (outsideCoverage(x, p) ? 'Outside their coverage' : undefined)}
                              />
                              {x.why === 'coverage' && x.near?.length ? (
                                <div className="tf-muted col-start-2 text-13">
                                  Closest: {x.near.slice(0, 2).map(whoName).join(', ')} — {x.o.st} but not {x.o.co}
                                </div>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ),
                    },
                  ],
                }
              })}
              emptyText="Every stage held for this reason has been placed. Nothing here needs a person."
            />
          </Card>
        )
      })}

      {exc.length ? null : (
        <Card>
          <Empty icon="✓">No exceptions. Every stage found an owner inside the rules.</Empty>
        </Card>
      )}
    </>
  )
}
