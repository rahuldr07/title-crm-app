import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Row, Rows } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { dayLabel } from '@/shared/lib/ist'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { compKindText, daysText, plural } from '@/domain/leave/leave.map'
import { blockedBy } from '@/shared/lib/buttonProps'

export function CompOffPanel({ mineId }: { mineId: string | undefined }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { toast } = useUi()
  const refused = leaveRefusal(book, 'Claiming compensatory leave', 'request', 'compOffs')
  const hasType = book.types.some((t) => t.is_comp_off)
  const mine = book.eligible
  const claims = book.compOffs

  return (
    <>
      {hasType ? null : (
        <Banner kind="r" icon="◷" title="No compensatory leave is set up">
          Working a rest day or a holiday earns nothing until a company admin adds a compensatory kind of leave under Policy.
        </Banner>
      )}
      <Card top={12}>
        <CardHead title="Days you worked and can claim" />
        {mine.length ? (
          <Rows bare>
            {mine.map((e) => (
              <Row
                key={e.work_on}
                title={`${dayLabel(e.work_on)} — ${compKindText(e.kind)}`}
                detail={`${Math.floor(e.worked_minutes / 60)}h ${e.worked_minutes % 60}m worked · earns ${plural(e.days, 'day')}`}
                right={
                  <Btn size="sm" {...blockedBy(refused, !hasType && 'There is no kind of leave to claim comp-off against.')} busy={busy} onClick={() => void writes.claim(e.work_on).then((o) => toast(o.error ?? 'Claim sent for approval'))}>
                    Claim
                  </Btn>
                }
              />
            ))}
          </Rows>
        ) : (
          <Note>Nothing to claim. A rest day or holiday you worked long enough shows up here.</Note>
        )}
      </Card>
      <Card top={16}>
        <CardHead title="Claims" />
        {claims.length ? (
          <Rows bare>
            {claims.map((c) => (
              <div className="rw" key={c.id}>
                <span className="warn text-lead">◷</span>
                <span>
                  <b>
                    {c.full_name} — {dayLabel(c.work_on)} · {plural(daysText(c.days), 'day')}
                  </b>
                  <div className="sd">
                    {compKindText(c.kind)}
                    {c.expires_on ? ` · use by ${dayLabel(c.expires_on)}` : ''}
                  </div>
                  {c.decision_note ? <div className="sd gr">Note: {c.decision_note}</div> : null}
                </span>
                {c.status === 'waiting' ? (
                  <DecideButtons can={c.can_decide} why={whyNot(c.staff_member_id === mineId)} busy={busy} noun="claim" onDecide={async (d, n) => (await writes.decideComp(c.id, d === 'refused' ? 'declined' : 'approved', n)).error} />
                ) : (
                  <Chip kind={c.status === 'approved' ? 'v' : c.status === 'declined' ? 'd' : 'n'}>{c.status}</Chip>
                )}
              </div>
            ))}
          </Rows>
        ) : (
          <Note>No compensatory claims yet.</Note>
        )}
      </Card>
    </>
  )
}
