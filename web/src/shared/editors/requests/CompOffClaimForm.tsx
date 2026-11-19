import { Btn } from '@/shared/ui/Button'
import { CardBody } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { blockedBy } from '@/shared/lib/buttonProps'
import { dayLabel } from '@/shared/lib/ist'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { compKindText, plural } from '@/domain/leave/leave.map'

export function CompOffClaimForm({ cancelLabel = 'Cancel', onDone, onCancel }: { cancelLabel?: string; onDone: (m: ToastSpec) => void; onCancel?: () => void }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const [fault, refuse] = useRefusal()
  const refused = leaveRefusal(book, 'Claiming compensatory leave', 'request', 'compOffs')
  const hasType = book.types.some((t) => t.is_comp_off)

  return (
    <>
      <Fault text={fault} />
      {book.eligible.length ? (
        <List bare>
          {book.eligible.map((e) => (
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
                      if (refuse(o.error)) onDone({ title: 'Claim sent for approval', rec: dayLabel(e.work_on) })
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
      {onCancel ? (
        <FormActions>
          <Btn variant="outline" onClick={onCancel}>
            {cancelLabel}
          </Btn>
        </FormActions>
      ) : null}
    </>
  )
}
