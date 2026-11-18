import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Loading, Skeleton, SkeletonLines, SkeletonText } from '@/shared/ui/Skeleton'
import type { ScoreBand } from '@/domain/quality/quality'
import { Chip } from '@/shared/ui/Chip'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'
import { useWorkflow } from '@/domain/company/workflow'
import { scoreWord } from '@/domain/quality/quality.map'

export function YourQualityCard({
  showScores,
  pending,
  rated,
  qavg,
  rangeLabel,
  band,
  onAll,
}: {
  band: ScoreBand | null
  showScores: boolean
  pending: boolean
  rated: QcEntry[]
  qavg: number | null
  rangeLabel: string
  onAll: () => void
}) {
  const { scale } = useWorkflow()
  return (
    <Card padded>
      <Label>Quality, {rangeLabel.toLowerCase()}</Label>
      {!showScores ? (
        <>
          <Note margin={0}>
            Scores are not shown to the person rated on this account.
          </Note>
          <Note top={10}>
            That is a company setting — <b>Reports → Quality → How scoring works → “Scores are
            visible to the person rated”</b>. An admin who can change quality rules turns it on.
          </Note>
        </>
      ) : pending ? (
        <Loading>
          <Inline gap={12} className="mt-2 mb-2.5 mx-0">
            <Skeleton className="h-9 w-30" />
            <SkeletonText className="w-40" />
          </Inline>
          <SkeletonLines lines={8} className="h-[298px]" />
        </Loading>
      ) : rated.length && qavg !== null ? (
        <>
          <div className="mt-1 mb-3">
            <div className="font-mono text-title font-semibold tabular-nums">
              {qavg.toFixed(2)} <span className="text-base font-medium">of 5</span>
            </div>
            <Inline gap={8} className="mt-1 text-13">
              {band ? <Chip kind={band.chip}>{band.label}</Chip> : null}
              <span>
                {band ? `${band.pct}% · ` : ''}from {rated.length} check{rated.length === 1 ? '' : 's'}
              </span>
            </Inline>
          </div>
          {rated.filter((x) => x.note).length ? (
            <List bare>
              {rated
                .filter((x) => x.note)
                .slice(0, 4)
                .map((x, i) => (
                  <ListItem
                    key={`${x.order}-${i}`}
                    icon={<span className="text-warning-strong text-base">⚑</span>}
                    title={<span className="text-13">{x.note}</span>}
                    detail={`${`${x.score} ${scoreWord(x.score, scale)}`.trim()} · ${x.order} · ${fmtDate(x.d)}`}
                  />
                ))}
            </List>
          ) : (
            <Note margin={0}>
              Nothing has been raised against your work in this range.
            </Note>
          )}
          <Btn variant="outline" size="sm" className="mwAll" onClick={onAll}>
            All of it
          </Btn>
        </>
      ) : (
        <Note margin={0}>
          Nothing of yours has been checked in this range.
        </Note>
      )}
    </Card>
  )
}
