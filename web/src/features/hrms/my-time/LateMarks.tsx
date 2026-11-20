import type { Person } from '@/data/types'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { fmtDate } from '@/shared/lib/format'
import { Btn } from '@/shared/ui/Button'
import { DataTable } from '@/shared/ui/DataTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { useAskFor } from './AskFor'

export function LateMarks({ me }: { me: Person }) {
  const clock = useTimeclock()
  const ask = useAskFor()
  const late = clock.late.filter((x) => x.who === me.id)
  return (
    <>
      <SectionHead>Late marks, last 30 days</SectionHead>
      <DataTable
        noun="late marks"
        mobile="cards"
        paged={false}
        cols={[
          { l: 'Date', w: 120, f: 0, card: 'primary' },
          { l: 'Due in (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Punched (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Late by', w: 90, f: 0, num: true, card: 'secondary' },
          { l: 'Reason' },
          { l: '', w: 110, f: 0, pin: 'end', sort: false },
        ]}
        rows={late.map((x) => ({
          id: x.id,
          c: [
            { v: fmtDate(x.d), sort: +x.d },
            { v: x.due },
            { v: x.at },
            { v: `${x.mins}m`, mono: true, sort: x.mins },
            { v: x.waived ? `Waived · ${x.why ?? 'no reason given'}` : (x.why ?? 'no reason given'), small: true },
            {
              raw: (
                <Btn variant="outline" size="sm" onClick={() => ask('fix', x.d)} aria-label={`Correct ${fmtDate(x.d)}`}>
                  Correct
                </Btn>
              ),
            },
          ],
        }))}
        emptyText="No late marks in the last 30 days. A punch after your shift start and its grace shows up here."
      />
    </>
  )
}
