import type { ChipKind } from '@/data/types'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { dayLabel } from '@/shared/lib/ist'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { compKindText, daysText, plural } from '@/domain/leave/leave.map'
import { blockedBy } from '@/shared/lib/buttonProps'

const claimState = (s: string): [string, ChipKind] =>
  s === 'approved' ? ['Approved', 'v'] : s === 'declined' ? ['Declined', 'd'] : s === 'waiting' ? ['Waiting', 'r'] : s === 'cancelled' ? ['Canceled', 'n'] : [`${s.slice(0, 1).toUpperCase()}${s.slice(1)}`, 'n']

export function CompOffPanel({ mineId }: { mineId: string | undefined }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const refused = leaveRefusal(book, 'Claiming compensatory leave', 'request', 'compOffs')
  const hasType = book.types.some((t) => t.is_comp_off)
  const mine = book.eligible
  const claims = book.compOffs

  return (
    <>
      <Fault text={fault} />
      {hasType ? null : (
        <Banner tone="warning" title="No compensatory leave is set up">
          Working a rest day or a holiday earns nothing until a company admin adds a compensatory kind of leave under Policy.
        </Banner>
      )}
      <Card>
        <CardHead title="Days you worked and can claim" />
        {mine.length ? (
          <List bare>
            {mine.map((e) => (
              <ListItem
                key={e.work_on}
                title={`${dayLabel(e.work_on)} — ${compKindText(e.kind)}`}
                detail={`${Math.floor(e.worked_minutes / 60)}h ${e.worked_minutes % 60}m worked · earns ${plural(e.days, 'day')}`}
                right={
                  <Btn
                    size="sm"
                    {...blockedBy(refused, !hasType && 'There is no kind of leave to claim comp-off against.')}
                    busy={busy}
                    onClick={() =>
                      void writes.claim(e.work_on).then((o) => {
                        if (refuse(o.error)) toast({ title: 'Claim sent for approval', rec: dayLabel(e.work_on) })
                      })
                    }
                  >
                    Claim
                  </Btn>
                }
              />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>Nothing to claim. A rest day or holiday you worked long enough shows up here.</Note>
          </CardBody>
        )}
      </Card>
      <Card top={16}>
        <CardHead title="Claims" />
        {claims.length ? (
          <List bare>
            {claims.map((c) => {
              const [label, kind] = claimState(c.status)
              return (
                <ListItem
                  key={c.id}
                  icon={<span className="text-warning-strong text-base">◷</span>}
                  title={`${c.full_name} — ${dayLabel(c.work_on)} · ${plural(daysText(c.days), 'day')}`}
                  detail={
                    <>
                      <span className="block">
                        {compKindText(c.kind)}
                        {c.expires_on ? ` · use by ${dayLabel(c.expires_on)}` : ''}
                      </span>
                      {c.decision_note ? <span className="block">Note: {c.decision_note}</span> : null}
                    </>
                  }
                  right={
                    c.status === 'waiting' ? (
                      <DecideButtons
                        can={c.can_decide}
                        why={whyNot(c.staff_member_id === mineId)}
                        busy={busy}
                        noun="claim"
                        rec={c.full_name}
                        onSettled={refuse}
                        onDecide={async (d, n) => (await writes.decideComp(c.id, d === 'refused' ? 'declined' : 'approved', n)).error}
                      />
                    ) : (
                      <Chip kind={kind}>{label}</Chip>
                    )
                  }
                />
              )
            })}
          </List>
        ) : (
          <CardBody>
            <Note>No compensatory claims yet.</Note>
          </CardBody>
        )}
      </Card>
    </>
  )
}
