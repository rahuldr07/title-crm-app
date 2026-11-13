import { useQuery } from '@tanstack/react-query'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { LoadFailed } from '@/shared/ui/ErrorBoundary'
import { DeliveryColumns } from '@/shared/ui/DeliveryColumns'
import { fetchReport, type ReportKind, type ReportWindow } from '@/domain/reports/reports.api'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { serverColumns } from '@/features/insight/reports/reportSeries'
import { useStageName } from '@/domain/company/naming'
import { useSession } from '@/domain/auth/SessionProvider'
import { cellText, groupText, windowed } from './reportTabs'

export function ServerReport({ kind, title, window }: { kind: ReportKind; title: string; window: ReportWindow }) {
  const stageName = useStageName()
  const { account } = useSession()
  const q = useQuery({
    queryKey: ['reports', 'run', account?.account_id, account?.tenant_id, kind, window.since ?? '', window.until ?? ''],
    queryFn: () => fetchReport(kind, window),
    retry: false,
    staleTime: 30_000,
  })

  if (q.isError) return <LoadFailed what={`The ${title} report`} error={q.error} onRetry={() => void q.refetch()} />
  if (q.isPending) return <Card padded>Loading the {title} report…</Card>
  const r = q.data
  const from = fmtDate(parseIso(r.since))
  const to = fmtDate(parseIso(r.until))
  if (r.rows.length === 0) return <Empty>No rows between {from} and {to}.</Empty>

  return (
    <>
      <Banner tone="info" margin={12}>
        {windowed(kind)
          ? `${from} to ${to}, by ${groupText(r.group)}.`
          : `Orders open now, by ${groupText(r.group)}. The date range does not apply.`}
      </Banner>
      {kind === 'received_delivered' ? (
        <div className="mb-4">
          <DeliveryColumns title="Delivered by day" days={serverColumns(r)} />
        </div>
      ) : null}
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
                <td key={c.key} className={c.kind === 'text' ? undefined : 'tf-cell-num'}>
                  {c.kind === 'text' && j === 0 ? <b>{cellText(c.kind, row[j] ?? null, c.key, stageName)}</b> : cellText(c.kind, row[j] ?? null, c.key, stageName)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {r.totals ? (
          <tfoot>
            <tr>
              {r.columns.map((c, j) => (
                <td key={c.key} className={c.kind === 'text' ? undefined : 'tf-cell-num'}>
                  <b>{cellText(c.kind, r.totals?.[j] ?? null, c.key, stageName)}</b>
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </MatrixTable>
    </>
  )
}
