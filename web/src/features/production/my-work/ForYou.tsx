import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import type { ForYouRow } from './myWork'
import { useVariant } from '@/shared/lib/appearance'

export function ForYou({ rows, onPost, dept }: { rows: readonly ForYouRow[]; onPost?: () => void; dept?: string }) {
  const reference = useVariant() === 'reference'
  return (
    <Card>
      <CardHead title={reference ? 'Team updates' : 'For you'} />
      {rows.length ? (
        <List bare>
          {rows.map((r) => (
            <ListItem
              key={r.id}
              wrap
              title={r.title}
              detail={<span className="line-clamp-2">{r.detail}</span>}
              right={
                r.to ? (
                  <Btn variant="ghost" size="sm" onClick={r.to.go}>
                    {r.to.label}
                  </Btn>
                ) : undefined
              }
            />
          ))}
        </List>
      ) : null}
      {!rows.length || onPost ? (
        <CardBody>
          <div className="grid justify-items-start gap-4">
            {rows.length ? null : <p className="m-0 text-sm text-ink2">Nothing needs you right now.</p>}
            {onPost ? (
              <Btn variant="outline" onClick={onPost}>
                {reference ? 'Post update' : `Post an update to ${dept ?? 'your team'}`}
              </Btn>
            ) : null}
          </div>
        </CardBody>
      ) : null}
    </Card>
  )
}
