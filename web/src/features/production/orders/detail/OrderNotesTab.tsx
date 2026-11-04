import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { Textarea } from '@/shared/ui/Controls'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { fmtDT, TZ } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import type { OrderNote } from './orderDetail'
import { Note } from '@/shared/ui/Layout'
import { blockedBy } from '@/shared/lib/buttonProps'

interface Props {
  note: string
  notes: readonly OrderNote[]
  onNote: (text: string) => void
  onPost: () => void
  locked: string | null
}

export function OrderNotesTab({ note, notes, onNote, onPost, locked }: Props) {
  return (
    <Card>
      <CardHead title="Internal notes" />
      <div className="p-4">
        <Textarea
          label="Add a note"
          rows={3}
          placeholder="Add a note — visible to your team only"
          value={note}
          disabled={!!locked}
          onChange={(e) => onNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && note.trim() && !locked) onPost()
          }}
        />
        {locked ? <Note top={8}>{locked}</Note> : null}
        <div className="mt-2.5">
          <Btn size="sm" {...blockedBy(locked, !note.trim() && 'Type the note first.')} onClick={onPost}>
            Add note
          </Btn>
        </div>
      </div>
      <List bare>
        {!notes.length ? <ListItem title="No notes on this order yet." /> : null}
        {notes.map((n) => (
          <ListItem
            key={n.id}
            icon={<Avatar name={n.by} />}
            title={n.by}
            detail={<span className={n.defect ? 'text-destructive-strong' : undefined}>{n.text}</span>}
            right={
              <span className="font-mono tabular-nums text-13">
                {fmtDT(n.at)} <Zone z={TZ} />
              </span>
            }
          />
        ))}
      </List>
    </Card>
  )
}
