import { useState, type ReactNode } from 'react'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Input } from '@/shared/ui/Controls'
import { Timeline } from '@/shared/ui/DetailList'
import { Fault } from '@/shared/ui/Fault'
import { Seg } from '@/shared/ui/Tabs'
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
  busy: boolean
  onPost: (text: string) => Promise<string | null> | string | null
  removable: (noteId: string) => boolean
  onRemove: (noteId: string) => void
}

export function OrderActivity({ events, notes, costs, waiting, when, postOff, busy, onPost, removable, onRemove }: Props) {
  const [filter, setFilter] = useState<FeedFilter>('all')
  const [text, setText] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const [posting, setPosting] = useState(false)
  const feed = activityFeed(events, notes, costs, filter, waiting)

  const post = async () => {
    if (busy || posting) return
    setPosting(true)
    const refused = text.trim() ? await onPost(text.trim()) : 'Type the note first.'
    setPosting(false)
    setFault(refused)
    if (!refused) setText('')
  }

  return (
    <Card id="activity">
      <CardHead title="Activity" />
      <CardBody>
        <div className="-mx-1 mb-4 overflow-x-auto px-1 pb-1 [&>[role=radiogroup]]:flex-nowrap">
          <Seg label="Show" options={FILTERS} value={filter} onChange={setFilter} />
        </div>
        {postOff ? (
          <p className="m-0 mb-5 text-13">{postOff}</p>
        ) : (
        <div className="mb-5 flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1 basis-60">
            <Input label="Add a note" placeholder="Add a note for everyone on this order" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void post()} />
          </div>
          <Btn busy={busy || posting} onClick={() => void post()}>
            Add note
          </Btn>
        </div>
        )}
        <Fault text={fault} />
        {feed.length ? (
          <Timeline
            entries={feed.map((e) => ({
              id: e.id,
              kind: e.kind,
              when: when(e.at),
              who: e.who,
              what: e.what,
              ...(e.quote ? { quote: e.quote } : {}),
              ...(e.noteId && removable(e.noteId) ? { action: <LinkButton onClick={() => onRemove(e.noteId ?? '')}>Remove</LinkButton> } : {}),
            }))}
          />
        ) : (
          <p className="m-0 text-13">{EMPTY[filter]}</p>
        )}
      </CardBody>
    </Card>
  )
}
