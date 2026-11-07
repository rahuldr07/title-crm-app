import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { UPDKIND } from '@/data/production'
import { fmtDate } from '@/shared/lib/format'
import type { Update } from '@/data/types'

export function YourUpdatesCard({ updates, onAdd }: { updates: Update[]; onAdd: () => void }) {
  return (
    <Card padded>
      <div className="flex items-center justify-between gap-3">
        <Label>What you wrote</Label>
        <Btn size="sm" onClick={onAdd}>
          Add an update
        </Btn>
      </div>
      {updates.length ? (
        <List bare>
          {updates.map((u) => (
            <ListItem
              key={u.id}
              title={
                <span className="font-normal">
                  <Chip kind={UPDKIND[u.kind] ?? 'n'}>{u.kind}</Chip> {u.b}
                </span>
              }
              detail={fmtDate(u.d)}
            />
          ))}
        </List>
      ) : null}
    </Card>
  )
}
