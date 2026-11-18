import { List, ListItem } from '@/shared/ui/List'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function HabitsDetail({ habits }: { habits: [reason: string, count: number][] }) {
  return (
    <>
      {habits.length ? (
        <List>
          {habits.map(([reason, n]) => (
            <ListItem
              key={reason}
              icon={<span className="text-destructive-strong">⚑</span>}
              title={reason}
              detail="the same thing raised on separate pieces of work"
              right={<span className="font-mono tabular-nums">{n} times</span>}
            />
          ))}
        </List>
      ) : (
        <Note size="body" margin={0}>
          Nothing has come up twice. What was raised was raised once.
        </Note>
      )}
      <Note top={12}>
        {
          'Something raised once is a slip. The same thing raised three times is a habit, and only the second kind is worth changing how you work for.'
        }
      </Note>
    </>
  )
}

export function ChecksDetail({ list }: { list: QcEntry[] }) {
  const { scale } = useWorkflow()
  return (
    <>
      {list.length ? (
        <List>
          {list.map((x, i) => (
            <ListItem
              key={`${x.order}-${i}`}
              icon={<span className={x.score < 5 ? 'text-destructive-strong' : 'text-success-strong'}>{x.score < 5 ? '⚑' : '✓'}</span>}
              title={x.order}
              detail={`${fmtDate(x.d)} · checked by ${x.byName}${x.note ? ` — ${x.note}` : ''}`}
              right={<span className="font-mono tabular-nums">{x.score} {scoreWord(x.score, scale)}</span>}
            />
          ))}
        </List>
      ) : (
        <Note size="body" margin={0}>
          No checks in this range.
        </Note>
      )}
      <Note top={12}>
        {
          'A check with nothing raised still counts. A run of clean work is the thing that makes one bad score readable as an exception.'
        }
      </Note>
    </>
  )
}
