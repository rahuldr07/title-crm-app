import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { UPDKIND } from '@/data/production'
import { fmtDate } from '@/shared/lib/format'
import type { Update } from '@/data/types'
import { Note } from '@/shared/ui/Layout'

export function YourUpdatesCard({ updates, onAdd }: { updates: Update[]; onAdd: () => void }) {
  return (
    <Card padded top={18}>
      <div className="flex items-start justify-between gap-3 pb-1">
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
      ) : (
        <Note size="body" margin={0}>
          Nothing yet. A handover note written today is the thing that saves someone an hour
          tomorrow.
        </Note>
      )}
      <Note top={12}>
        Updates cannot be edited once posted. That is what makes them worth reading back.
      </Note>
    </Card>
  )
}
