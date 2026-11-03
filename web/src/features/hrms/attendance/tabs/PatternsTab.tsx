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
  const flagged = list.map((p) => ({ p, a: absencePattern(p.id) })).filter((x) => x.a.flags.length)

  if (!flagged.length) {
    return (
      <Card padded>
        <Note size="body" margin={0}>
          No patterns worth raising. Absence is spread the way you would expect it to be.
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
                <span className="tf-muted font-normal">
                  · {a.total} days taken, {a.lop} unpaid
                </span>
              </>
            }
            detail={a.flags.map(([head, why]) => (
              <span className="block" key={head}>
                <b className="inline">{head}</b> — {why}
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
      <Note top={10}>
        Patterns, not totals. Somebody who took three weeks in one go does not appear here; somebody
        who takes every third Monday does. The second is the one a manager can actually help with.
      </Note>
    </>
  )
}
