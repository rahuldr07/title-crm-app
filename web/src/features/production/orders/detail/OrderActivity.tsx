import { useState, type ReactNode } from 'react'
import { ActivityFeed, Composer } from '@/shared/ui/ActivityFeed'
import { LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Seg } from '@/shared/ui/Seg'
import { activityFeed, type FeedCost, type FeedEvent, type FeedFilter, type FeedNote } from './activityFeed'

const FILTERS: readonly (readonly [FeedFilter, string])[] = [
  ['all', 'All'],
  ['notes', 'Notes'],
  ['moves', 'Moves'],
  ['charges', 'Charges'],
  ['waiting', 'Waiting'],
]

const EMPTY: Record<FeedFilter, string> = {
  all: 'Nothing has happened on this order yet.',
  notes: 'No notes yet. Add one above for everyone on the order.',
  moves: 'No moves yet.',
  charges: 'No charges recorded.',
  waiting: 'This order has not waited on anyone.',
}

interface Props {
  events: readonly FeedEvent[]
  notes: readonly FeedNote[]
  costs: readonly FeedCost[]
  waiting: readonly string[]
  when: (at: Date) => ReactNode
  postOff: string | null
  readOnly?: boolean
  busy: boolean
  onPost: (text: string) => Promise<string | null> | string | null
  removable: (noteId: string) => boolean
  onRemove: (noteId: string) => void
  thread?: ReactNode
  mode?: 'history' | 'notes'
}

export function OrderActivity({ events, notes, costs, waiting, when, postOff, readOnly, busy, onPost, removable, onRemove, thread, mode }: Props) {
  const [picked, setFilter] = useState<FeedFilter>('all')
  const filter: FeedFilter = mode === 'notes' ? 'notes' : picked
  const feed = activityFeed(events, notes, costs, filter, waiting)

  return (
    <Card id={mode === 'notes' ? 'notes' : 'activity'} className="min-w-0" {...(mode ? {} : { collapsible: true, defaultOpen: false })}>
      <CardHead title={mode === 'notes' ? 'Notes' : mode === 'history' ? 'History' : 'Notes and activity'} />
      <CardBody>
        <div className="grid gap-3 [&_.tf-feed]:grid [&_.tf-feed]:gap-2 [&_.tf-feed>li]:rounded-ctl [&_.tf-feed>li]:border [&_.tf-feed>li]:border-border [&_.tf-feed>li]:bg-card [&_.tf-feed>li]:px-3.5">
          {mode === 'notes' ? thread : null}
          {mode === 'notes' ? null : <div className="-mx-1 overflow-x-auto px-1 pb-1 [&>[role=radiogroup]]:flex-nowrap pointer-coarse:[&_[role=radio]]:min-w-11 max-[639px]:[&_[role=radio]]:min-w-11 max-[639px]:[&_[role=radio]]:px-2.5">
            <Seg label="Show" options={FILTERS} value={filter} onChange={setFilter} />
          </div>}
          {readOnly || mode === 'history' ? null : postOff ? (
            <p className="m-0 text-13">{postOff}</p>
          ) : (
            <Composer label="Add a note" placeholder="Add a note. Everyone on this order sees it." send="Add note" onSend={async (text) => (busy ? 'Another change is being saved.' : onPost(text))} />
          )}
          <ActivityFeed
            label="Activity on this order"
            empty={readOnly && filter === 'notes' ? 'No notes yet.' : EMPTY[filter]}
            entries={feed.map((e) => ({
              id: e.id,
              kind: e.kind,
              who: e.who,
              text: e.text,
              when: when(e.at),
              ...(e.quote ? { quote: e.quote } : {}),
              ...(e.noteId && removable(e.noteId) ? { action: <LinkButton onClick={() => onRemove(e.noteId ?? '')}>Remove</LinkButton> } : {}),
            }))}
          />
        </div>
      </CardBody>
    </Card>
  )
}
