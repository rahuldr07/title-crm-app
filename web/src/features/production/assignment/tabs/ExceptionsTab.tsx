import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Empty, Banner } from '@/shared/ui/Banner'
import { PersonPicker } from '@/shared/ui/PersonPicker'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useSession } from '@/domain/auth/SessionProvider'
import { ASSIGN_STAGES } from '@/data/org'
import { routeNeeds } from '@/domain/auth/permissions'
import type { AssignmentBoard, Exception } from '@/domain/assignment/engine'
import { EXCLUSION, wouldSelfReview, type ExclusionReason } from '@/domain/assignment/narrow'
import { openExceptions, orderAsEdited, orderById, pipelineToday, useOrderState } from '@/domain/orders/orders'
import { assignRefusal, setAssignee, targetBreach } from '@/domain/orders/orderWrites'
import { assignedToast } from '@/domain/orders/assignToast'
import { whoName, useStaff } from '@/domain/people/roster'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { exceptionRows, outsideCoverage } from '@/features/production/assignment/exceptions'

const REMEDY: Record<ExclusionReason, string> = {
  capacity: 'Raising a target or adding someone to the department clears all of these.',
  self: 'The person free for the QC is the one who did the work, and nobody checks their own. Assign someone else from the department.',
  unavailable: 'Everyone in that department is on leave or off shift today.',
  coverage:
    'This is not a roster problem — the people are there, they are simply not qualified for that state, county or product. Widening somebody’s coverage clears the whole group.',
  'no-dept': 'Nobody is a member of that department at all.',
}

const SHOWN_PER_CAUSE = 5

function stagesIn(list: Exception[], name: (k: string) => string): string {
  const n = list.reduce<Record<string, number>>((acc, e) => ({ ...acc, [e.stage]: (acc[e.stage] ?? 0) + 1 }), {})
  return ASSIGN_STAGES.filter((st) => n[st])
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
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  useOrderState()

  const { run } = board
  const exc = openExceptions()
  const { orders } = pipelineToday()
  const total = orders.length * ASSIGN_STAGES.length

  const byWhy = exc.reduce<Record<string, Exception[]>>((acc, e) => {
    ;(acc[e.why] = acc[e.why] ?? []).push(e)
    return acc
  }, {})

  const deptOut = run.deptOut

  const assign = (e: Exception, id: string) => {
    if (!id) return
    const order = orderById(e.o.id)
    const paired = wouldSelfReview(order ? orderAsEdited(order).a : (e.o.plan ?? {}), e.stage, id)
    if (paired) {
      openModal({
        title: 'That would be self-review',
        body: (
          <Note plain size="body">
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
      const undo = assignRefusal(me, e.o.id) === null ? () => void refuse(setAssignee(me, e.o.id, e.stage, null)) : null
      toast(
        assignedToast(
          `${stageName(e.stage)} given to ${whoName(id)}`,
          e.o.id,
          left ? `${left} still need a person.` : 'Every stage is placed.',
          undo,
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
      <Banner
        tone={exc.length ? 'warning' : 'success'}
        title={`${exc.length} stage${exc.length === 1 ? '' : 's'} could not be placed`}
        action={
          <Btn variant="outline" size="sm" onClick={() => onTab('Rules')}>
            Change the rules
          </Btn>
        }
      >
        Out of {total} across {orders.length} orders. Everything else went out automatically as it arrived — these are
        the only ones waiting on a person.
        <div className="mt-1 text-small">
          {stageName('Doc Req')} is not assigned here — it is an exception branch, given out only when an order enters
          it.
        </div>
      </Banner>

      {deptOut.length ? (
        <Banner
          tone="danger"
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
            const allOnLeave = members.every((s) => s.avail === 'leave')
            return (
              <span key={d}>
                {stageName(d)} is staffed by {members.map((s) => s.n).join(', ')} —{' '}
                {members.length === 1 ? 'one person, and they are' : 'all of whom are'}{' '}
                {allOnLeave ? 'on leave' : 'unavailable'}.{' '}
              </span>
            )
          })}
          Any order that needs it today has nowhere to go.
          <div className="mt-1 text-small">This is why a department with one member is worth watching.</div>
        </Banner>
      ) : null}

      <SectionHead>Grouped by why — fixing the cause clears the whole group</SectionHead>

      {Object.entries(byWhy).map(([why, list]) => {
        const [label, tone] = EXCLUSION[why as ExclusionReason]
        const shown = list.slice(0, expanded[why] ? list.length : SHOWN_PER_CAUSE)
        return (
          <Card key={why} bottom={13}>
            <CardHead
              title={label}
              actions={
                <Chip kind={tone === 'bad' ? 'd' : 'r'}>
                  {list.length} stage{list.length === 1 ? '' : 's'}
                </Chip>
              }
            />
            <CardBody style={{ paddingBottom: 0 }}>
              <Note bottom={13}>
                {stagesIn(list, stageName)}. {REMEDY[why as ExclusionReason]}
              </Note>
            </CardBody>
            <DataTable
              frame={false}
              noun="stages"
              numbered
              min={700}
              cols={[
                { l: 'Order', w: 150, f: 0 },
                { l: 'Stage', w: 120, f: 0 },
                { l: 'Product', w: 130, f: 0 },
                { l: 'What you can do' },
              ]}
              rows={exceptionRows(shown, everyone).map(({ e, id, people }) => ({
                id,
                c: [
                  { v: e.o.id, mono: true, s: `${e.o.cl} · ${e.o.co ? `${e.o.co}, ${e.o.st}` : e.o.st}` },
                  { v: stageName(e.stage) },
                  { v: e.o.pr },
                  {
                    raw: (
                      <div className="min-w-48 max-w-72">
                        <PersonPicker
                          label={`Assign ${e.o.id} ${stageName(e.stage)} manually`}
                          stage={e.stage}
                          people={people}
                          value=""
                          placeholder="Choose someone"
                          onChange={(who) => assign(e, who)}
                          onOverTarget={(p) => assign(e, p.id)}
                          note={(p) => (outsideCoverage(e, p) ? 'Outside their coverage' : undefined)}
                        />
                        {e.why === 'coverage' && e.near?.length ? (
                          <div className="tf-muted mt-1 text-label">
                            Closest: {e.near.slice(0, 2).map(whoName).join(', ')} — {e.o.st} but not {e.o.co}
                          </div>
                        ) : null}
                      </div>
                    ),
                  },
                ],
              }))}
              emptyText="Every stage held for this reason has been placed. Nothing here needs a person."
              below={
                list.length > SHOWN_PER_CAUSE ? (
                  <div className="py-1.5 px-0">
                    <Btn
                      variant="outline"
                      size="sm"
                      aria-expanded={!!expanded[why]}
                      onClick={() => setExpanded((x) => ({ ...x, [why]: !x[why] }))}
                    >
                      {expanded[why] ? 'Show fewer' : `Show ${list.length - SHOWN_PER_CAUSE} more of the same kind`}
                    </Btn>
                  </div>
                ) : null
              }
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
