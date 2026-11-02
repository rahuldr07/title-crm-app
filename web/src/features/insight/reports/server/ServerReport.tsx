import { useQuery } from '@tanstack/react-query'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { LoadFailed } from '@/shared/ui/ErrorBoundary'
import { fetchReport, type ReportKind } from '@/domain/reports/reports.api'
import { cellText } from './reportTabs'

export function ServerReport({ kind, title }: { kind: ReportKind; title: string }) {
  const q = useQuery({ queryKey: ['reports', 'run', kind], queryFn: () => fetchReport(kind), retry: false, staleTime: 30_000 })

  if (q.isError) return <LoadFailed what={`The ${title} report`} error={q.error} onRetry={() => void q.refetch()} />
  if (q.isPending) return <Card padded>Loading the {title} report…</Card>
  const r = q.data
  if (r.rows.length === 0) return <Empty>No rows between {r.since} and {r.until}.</Empty>

  return (
    <>
      <Banner tone="info" margin={12}>
        {r.since} to {r.until}, grouped by {r.group}.
      </Banner>
      <MatrixTable label={title} min={640}>
        <thead>
          <tr>
            {r.columns.map((c) => (
              <Th key={c.key} num={c.kind !== 'text'}>
                {c.label}
              </Th>
            ))}
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row, i) => (
            <tr key={i}>
              {r.columns.map((c, j) => (
                <td key={c.key} className={c.kind === 'text' ? undefined : 'n'}>
                  {c.kind === 'text' && j === 0 ? <b>{cellText(c.kind, row[j] ?? null)}</b> : cellText(c.kind, row[j] ?? null)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {r.totals ? (
          <tfoot>
            <tr>
              {r.columns.map((c, j) => (
                <td key={c.key} className={c.kind === 'text' ? undefined : 'n'}>
                  <b>{cellText(c.kind, r.totals?.[j] ?? null)}</b>
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </MatrixTable>
    </>
  )
}
