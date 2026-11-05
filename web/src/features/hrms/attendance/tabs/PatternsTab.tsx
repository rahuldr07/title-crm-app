import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { absencePattern } from '@/domain/attendance/attendance'
import type { Person } from '@/data/types'
import { Note } from '@/shared/ui/Layout'

export function PatternsTab({
  list,
  openPerson,
}: {
  list: Person[]
  openPerson: (id: string) => void
}) {
  const flagged = list
    .map((p) => ({ p, a: absencePattern(p.id) }))
    .filter((x) => x.a.flags.length)
    .sort((x, y) => y.a.lop - x.a.lop || y.a.total - x.a.total)
  const readings = [...new Set(flagged.flatMap(({ a }) => a.flags.map(([, why]) => why)))]

  if (!flagged.length) {
    return (
      <Card padded>
        <Note size="body" margin={0}>
          No patterns worth raising.
        </Note>
      </Card>
    )
  }

  return (
    <>
      <List>
        {flagged.map(({ p, a }) => (
          <ListItem
            key={p.id}
            icon={<span className="text-warning-strong text-base">◷</span>}
            title={
              <>
                {p.n}{' '}
                <span className="font-normal">· {a.total} days taken</span>
              </>
            }
            detail={a.flags.map(([head]) => (
              <span className="block" key={head}>
                {head}
              </span>
            ))}
            right={
              <Btn variant="outline" size="sm" onClick={() => openPerson(p.id)}>
                Their record
              </Btn>
            }
          />
        ))}
      </List>
      <Card padded top={16}>
        <b>How to read these</b>
        <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-13">
          {readings.map((why) => (
            <li key={why}>{why}</li>
          ))}
        </ul>
      </Card>
    </>
  )
}
