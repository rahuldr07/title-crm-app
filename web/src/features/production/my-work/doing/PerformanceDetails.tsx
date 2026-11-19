import { List, ListItem } from '@/shared/ui/List'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function ChecksDetail({ list }: { list: QcEntry[] }) {
  const { scale } = useWorkflow()
  return (
    <>
      {list.length ? (
        <List>
          {list.map((x, i) => (
            <ListItem
              key={`${x.order}-${i}`}
              icon={<span className={x.score < 5 ? 'text-danger-text' : 'text-success-text'}>{x.score < 5 ? '⚑' : '✓'}</span>}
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
