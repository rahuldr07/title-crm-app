import { useStageName } from '@/domain/company/naming'
import type { CSSProperties } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from './Avatar'
import { Banner } from './Banner'
import { Card, Label } from './Card'
import { List, ListItem } from './List'
import { cn } from '@/shared/lib/cn'
import {
  aboutOther,
  whenWord,
  wishFor,
  wishIcon,
  wishNote,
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
         
          title={wishFor(c)}
        >
          {wishNote(c, firstName)}
        </Banner>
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
              title={`${wishIcon(c)} ${aboutOther(c)}`}
              detail={`${c.person.dep.map(stageName).join(', ') || 'No department'} · ${fmtDate(c.at)}`}
              right={<span className={cn('text-13', c.inDays === 0 && 'text-success-strong')}>{whenWord(c.inDays)}</span>}
              onClick={() => navigate({ to: '/staff/$personId', params: { personId: c.person.id } })}
            />
          ))}
        </List>
      ) : (
        <p className="m-0 text-13">
          {empty}
        </p>
      )}

      {today.length ? (
        <p className="mt-3 text-13">
          {today.length === 1 ? 'This one is today' : `${today.length} of these are today`} — worth a
          word before the day goes.
        </p>
      ) : null}
    </Card>
  )
}
