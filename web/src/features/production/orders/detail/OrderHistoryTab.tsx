import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Rows } from '@/shared/ui/DetailList'
import { fmtDT, TZ } from '@/shared/lib/format'
import type { HistoryRow } from './orderDetail'
import { Note } from '@/shared/ui/Layout'

export function OrderHistoryTab({ rows, server = false, problem = null }: { rows: readonly HistoryRow[]; server?: boolean; problem?: string | null }) {
  return (
    <>
      <Card>
        <CardHead title="Activity log" actions={<Chip kind="v">Append-only</Chip>} />
        {problem ? <Note margin="12px">{problem}</Note> : null}
        <Rows bare>
          {rows.map(([at, what, by, detail], i) => (
            <div className="rw" key={i}>
              <span className="gr">·</span>
              <span>
                <b>{what}</b>
                <div className="sd">{detail}</div>
              </span>
              <span className="text-right">
                <div className="mono gr text-label">
                  {fmtDT(at)} {TZ}
                </div>
                <div className="sd">{by}</div>
              </span>
            </div>
          ))}
        </Rows>
      </Card>
      <Note top={12}>
        {server
          ? 'Every status change is recorded by the server with who and when. Assignments, notes and ratings are not on the server yet.'
          : 'Every status change, assignment, field edit, cost, note and QC rating is recorded with who and when. Until the server accepts writes, entries made here last for this session.'}
      </Note>
    </>
  )
}
