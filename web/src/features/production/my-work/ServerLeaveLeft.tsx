import { Meter, BarGrid } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Note } from '@/shared/ui/Layout'
import { useGo } from '@/shared/hooks/useGo'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { daysText } from '@/domain/leave/leave.map'

export function ServerLeaveLeft() {
  const navigate = useGo()
  const book = useLeaveBook()
  const list = (book.balances?.balances ?? []).filter((b) => !b.is_comp_off)
  return (
    <Card padded>
      <Label>Leave you have left</Label>
      {book.unread.includes('balances') ? <Note>Your balances could not be read from the server.</Note> : null}
      {list.map((b) => (
        <BarGrid key={b.leave_type_id} cols="130px 1fr 78px" gap={11} padding="6px 0" fontSize="var(--text-sm)">
          <span>
            <Chip kind="n">{b.name}</Chip>
          </span>
          <Meter value={Number(b.left)} max={Math.max(1, Number(b.earned))} />
          <span className="font-mono tabular-nums text-right">
            {daysText(b.left)} of {daysText(b.earned)}
          </span>
        </BarGrid>
      ))}
      <div className="mt-3">
        <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/me/time', search: { part: 'leave' } })}>
          Apply for leave
        </Btn>
      </div>
    </Card>
  )
}
