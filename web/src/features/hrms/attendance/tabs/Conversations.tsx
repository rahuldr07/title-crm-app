import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { worthAConversation } from '@/features/hrms/attendance/patterns'
import type { Leave, Person } from '@/data/types'
import { Note } from '@/shared/ui/Layout'

const SHOWN = 5

export function Conversations({
  list,
  leave,
  openPerson,
}: {
  list: Person[]
  leave: readonly Leave[]
  openPerson: (id: string) => void
}) {
  const flagged = worthAConversation(list, leave)
  if (!flagged.length) return null
  const readings = [...new Set(flagged.flatMap(({ a }) => a.flags.map(([, why]) => why)))]
  return (
    <Card top={24}>
      <CardHead title="Worth a conversation" />
      <List bare>
        {flagged.slice(0, SHOWN).map(({ p, a }) => (
          <ListItem
            key={p.id}
            wrap
            icon={<span className="text-warning-strong text-base">◷</span>}
            title={
              <>
                {p.n} <span className="font-normal">· {a.total} days of leave taken</span>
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
      <CardBody>
        {flagged.length > SHOWN ? <Note bottom={8}>{flagged.length - SHOWN} more with the same kind of pattern. The five with the most unpaid days are shown.</Note> : null}
        <ul className="grid list-disc gap-1.5 pl-5 text-13">
          {readings.map((why) => (
            <li key={why}>{why}</li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}
