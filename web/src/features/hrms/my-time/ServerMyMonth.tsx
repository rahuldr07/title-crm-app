import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { istToday, useDays } from '@/domain/attendance/useAttendanceServer'
import { minutesText, monthRange, monthTotals } from '@/domain/attendance/attendance.map'

export function ServerMyMonth() {
  const book = useAttendanceBook()
  const mine = book.today?.day.staff_member_id
  const today = istToday()
  const { first, label } = monthRange(today)
  const days = useDays(first, today, !!mine, mine)
  const t = mine && days.data ? monthTotals(days.data).get(mine) : undefined
  return (
    <Card padded>
      <Label>Your {label}</Label>
      {days.isError ? (
        <Note>Your month could not be read from the server.</Note>
      ) : !mine ? (
        <Note>Your account has no staff record, so there is no month to count.</Note>
      ) : (
        (
          [
            ['Days present', t?.present ?? 0],
            ['Days at home', t?.home ?? 0],
            ['Days late', t?.late ?? 0],
            ['Days absent', t?.absent ?? 0],
            ['Missing punches', t?.missing ?? 0],
            ['Worked', minutesText(t?.worked ?? 0)],
          ] as [string, string | number][]
        ).map((r) => <DetailRow key={r[0]} label={r[0]} value={<b className="font-mono tabular-nums">{r[1]}</b>} />)
      )}
    </Card>
  )
}
