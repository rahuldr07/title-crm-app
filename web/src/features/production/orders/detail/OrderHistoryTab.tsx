import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { fmtDT, TZ } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import type { HistoryRow } from './orderDetail'
import { Note } from '@/shared/ui/Layout'

export function OrderHistoryTab({ rows, server = false, problem = null }: { rows: readonly HistoryRow[]; server?: boolean; problem?: string | null }) {
  return (
    <>
      <Card>
        <CardHead title="Activity log" actions={<Chip kind="v">Append-only</Chip>} />
        {problem ? <Note margin="12px">{problem}</Note> : null}
        <List>
          {rows.map(([at, what, by, detail], i) => (
            <ListItem
              key={i}
              icon="·"
              title={what}
              detail={detail}
              right={
                <span className="text-right">
                  <span className="block font-mono tabular-nums text-label">
                    {fmtDT(at)} <Zone z={TZ} />
                  </span>
                  <small>{by}</small>
                </span>
              }
            />
          ))}
        </List>
      </Card>
      <Note top={12}>
        {server
          ? 'Every status change is recorded by the server with who and when. Assignments, notes and ratings are not on the server yet.'
          : 'Every status change, assignment, field edit, cost, note and QC rating is recorded with who and when. Until the server accepts writes, entries made here last for this session.'}
      </Note>
    </>
  )
}
