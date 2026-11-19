import { Banner } from '@/shared/ui/Banner'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { dayLabel } from '@/shared/lib/ist'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { compKindText, compOffState, daysText, plural } from '@/domain/leave/leave.map'
import { CompOffClaimForm } from '@/shared/editors/requests/CompOffClaimForm'

export function CompOffPanel({ mineId }: { mineId: string | undefined }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const hasType = book.types.some((t) => t.is_comp_off)
  const claims = book.compOffs

  return (
    <>
      <Fault text={fault} />
      {hasType ? null : (
        <Banner tone="warning" title="No compensatory leave is set up">
          Working a rest day or a holiday earns nothing until a company admin adds a compensatory kind of leave in Settings, under Leave policy and kinds.
        </Banner>
      )}
      <Card>
        <CardHead title="Days you worked and can claim" />
        <CompOffClaimForm onDone={toast} />
      </Card>
      <Card top={16}>
        <CardHead title="Claims" />
        {claims.length ? (
          <List bare>
            {claims.map((c) => {
              const [label, kind] = compOffState(c.status)
              return (
                <ListItem
                  key={c.id}
                  icon={<span className="text-warning-text text-base">◷</span>}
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
