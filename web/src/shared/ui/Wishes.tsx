import { useStageName } from '@/domain/company/naming'
import type { CSSProperties } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from './Avatar'
import { Banner } from './Banner'
import { Card, Label } from './Card'
import { List, ListItem } from './List'
import { Chip } from './Chip'
import { cn } from '@/shared/lib/cn'
import { useVariant } from '@/shared/lib/appearance'
import {
  aboutOther,
  whenWord,
  wishFor,
  type Celebration,
} from '@/domain/people/celebrations'
import { fmtDate } from '@/shared/lib/format'

export function YourWish({
  celebrations,
  firstName,
}: {
  celebrations: Celebration[]
  firstName: string
}) {
  if (!celebrations.length) return null

  return (
    <>
      {celebrations.map((c) => (
        <Banner
          key={`${c.person.id}-${c.kind}`}
          tone="success"
         
          title={`${wishFor(c)}, ${firstName}`}
        />
      ))}
    </>
  )
}

export function TeamWishes({
  celebrations,
  title = 'Birthdays and anniversaries',
  empty = 'Nothing in the next few days.',
  style,
}: {
  celebrations: Celebration[]
  title?: string
  empty?: string
  style?: CSSProperties
}) {
  const navigate = useGo()
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  const today = celebrations.filter((c) => c.inDays === 0)
  const soon = celebrations.filter((c) => c.inDays > 0)

  return (
    <Card padded style={style ?? {}}>
      <Label>{title}</Label>

      {celebrations.length ? (
        <List bare>
          {[...today, ...soon].map((c) => (
            <ListItem
              key={`${c.person.id}-${c.kind}`}
              icon={<Avatar name={c.person.n} />}
              title={aboutOther(c)}
              detail={`${c.person.dep.map(stageName).join(', ') || 'No department'} · ${fmtDate(c.at)}`}
              right={reference ? <Chip kind={c.inDays === 0 ? 'v' : 'b'}>{whenWord(c.inDays).replace(/^./, (l) => l.toUpperCase())}</Chip> : <span className={cn('text-13', c.inDays === 0 && 'text-success-text')}>{whenWord(c.inDays)}</span>}
              onClick={() => navigate({ to: '/people/$personId', params: { personId: c.person.id } })}
            />
          ))}
        </List>
      ) : (
        <p className="m-0 text-13">
          {empty}
        </p>
      )}

    </Card>
  )
}
