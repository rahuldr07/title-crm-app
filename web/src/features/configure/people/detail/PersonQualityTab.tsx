import { Meter } from '@/shared/ui/Bar'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { RatingsTable } from '@/shared/ui/RatingsTable'
import { Loading, SkeletonLines, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'
import type { QcEntry } from '@/data/quality'
import type { CheckKind } from './personDetail'
import { averageText, qcAverage, reasonCounts } from '@/domain/quality/quality'
import { Inline, Note } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

export function PersonQualityTab({
  withheld,
  rated,
  given,
  qavg,
  teamAvg,
  loading,
  rangeLabel,
  onChecks,
}: {
  withheld: string | null
  rated: QcEntry[]
  given: QcEntry[]
  qavg: number | null
  teamAvg: number | null
  loading: boolean
  rangeLabel: string
  onChecks: (kind: CheckKind) => void
}) {
  const defects = rated.filter((x) => x.defect)
  const clean = rated.filter((x) => !x.crit)
  const gavg = qcAverage(given)
  const reasons = reasonCounts(rated)
  const busyValue = loading ? <SkeletonValue className="w-16" /> : null
  const busyDetail = loading ? <SkeletonText className="w-4/5" /> : null

  if (withheld)
    return (
      <Card padded top={16}>
        <Note margin={0}>
          {withheld}
        </Note>
      </Card>
    )

  return (
    <>
      <Kpis style={{ marginTop: 16 }}>
        <Kpi
          title="Quality"
          value={busyValue ?? averageText(qavg)}
          detail={busyDetail ?? `${rated.length} ratings`}
          hint="Every rating on their work"
          onClick={() => onChecks('all')}
        />
        <Kpi
          title="Defects"
          value={
            busyValue ?? (
              <span className={!rated.length ? '' : defects.length ? 'text-destructive-strong' : 'text-success-strong'}>
                {rated.length ? defects.length : '—'}
              </span>
            )
          }
          tone={defects.length ? 'bad' : undefined}
          detail={busyDetail ?? (rated.length ? 'a 3 or below' : 'nothing to count')}
          hint="The ones scored 3 or below"
          onClick={() => onChecks('defect')}
        />
        <Kpi
          title="Clean"
          value={
            busyValue ?? (
              <span className={rated.length ? 'text-success-strong' : ''}>{rated.length ? clean.length : '—'}</span>
            )
          }
          detail={
            busyDetail ??
            (rated.length
              ? `${Math.round((clean.length / rated.length) * 100)}% straight fives`
              : 'never rated in this range')
          }
          hint="The ones with nothing raised"
          onClick={() => onChecks('clean')}
        />
        <Kpi
          title="Ratings they gave"
          value={busyValue ?? (given.length || '—')}
          detail={busyDetail ?? (gavg !== null ? `averaging ${gavg.toFixed(2)}` : 'not a QC role')}
          hint="What they raised on other people"
          onClick={() => onChecks('gave')}
        />
      </Kpis>

      {loading ? (
        <>
          <Loading>
            <SkeletonText className="mx-0.5 mt-6.5 mb-3 w-48 text-xs" />
            <Card padded>
              <SkeletonLines lines={4} className="h-[127px]" />
            </Card>
          </Loading>
          <SectionHead>Every rating — {rangeLabel}</SectionHead>
          <RatingsTable rows={[]} loading />
        </>
      ) : rated.length ? (
        <>
          {reasons.length ? (
            <>
              <SectionHead>Why marks came off</SectionHead>
              <Card>
                <List bare>
                  {reasons.map(([why, n]) => (
                    <ListItem
                      key={why}
                      icon={<span className={cx(n > 1 ? 'text-warning-strong' : '', 'text-base')}>{n > 1 ? '⚑' : '·'}</span>}
                      title={why}
                      detail={n > 1 ? <span className="text-warning-strong">{n} times — a habit, not a slip</span> : undefined}
                      right={<span className="font-mono tabular-nums">{n}</span>}
                    />
                  ))}
                </List>
              </Card>
            </>
          ) : (
            <Card padded top={16}>
              <Note margin={0}>
                Every rating in this range was a straight 5 on all three criteria.
              </Note>
            </Card>
          )}

          <SectionHead>Every rating — {rangeLabel}</SectionHead>
          <RatingsTable rows={rated} />
        </>
      ) : (
        <Card padded top={16}>
          <Note margin={0}>
            No ratings in this range. Either their work was not checked, or they do not do work that
            gets checked.
          </Note>
        </Card>
      )}

      {given.length && gavg !== null && teamAvg !== null ? (
        <>
          <SectionHead>As a checker — {given.length} ratings given</SectionHead>
          <Card padded>
            <Inline align="baseline" gap={10} className="mb-2.5">
              <b className="font-mono tabular-nums text-page">
                {gavg.toFixed(2)}
              </b>
              <span>
                average given, against {averageText(teamAvg)} across everyone
              </span>
            </Inline>
            <Meter
              value={Math.min(100, Math.round((gavg / 5) * 100))}
              max={100}
              tone={Math.abs(gavg - teamAvg) > 0.06 ? 'warn' : 'ok'}
            />
            <Note top={12}>
              {Math.abs(gavg - teamAvg) <= 0.06 ? (
                'They mark in line with everyone else, so their scores can be compared with anyone’s.'
              ) : gavg > teamAvg ? (
                <>
                  They mark <b>{(gavg - teamAvg).toFixed(2)} higher</b> than the company average. Work
                  they check will look better than the same work checked by someone else — worth
                  knowing before comparing two people’s scores.
                </>
              ) : (
                <>
                  They mark <b>{(teamAvg - gavg).toFixed(2)} lower</b> than the company average. Anyone
                  they check will look worse than the same work checked by someone else.
                </>
              )}
            </Note>
            <Note>
              On a scale where almost everything is a 5, who checks the work can matter more than who
              did it.
            </Note>
          </Card>
        </>
      ) : null}
    </>
  )
}
