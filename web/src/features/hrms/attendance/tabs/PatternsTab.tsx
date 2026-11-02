import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Rows } from '@/shared/ui/DetailList'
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
      <Card>
        <Rows bare>
          {flagged.map(({ p, a }) => (
            <div className="rw" key={p.id}>
              <span className="warn text-lead">
                ◷
              </span>
              <span>
                <b>{p.n}</b>{' '}
                <span className="gr">
                  · {a.total} days taken, {a.lop} unpaid
                </span>
                {a.flags.map(([head, why]) => (
                  <div className="sd mt-1" key={head}>
                    <b>{head}</b> — {why}
                  </div>
                ))}
              </span>
              <span>
                <Btn variant="outline" size="sm" onClick={() => openPerson(p.id)}>
                  Their record
                </Btn>
              </span>
            </div>
          ))}
        </Rows>
      </Card>
      <Note top={10}>
        Patterns, not totals. Somebody who took three weeks in one go does not appear here; somebody
        who takes every third Monday does. The second is the one a manager can actually help with.
      </Note>
    </>
  )
}
