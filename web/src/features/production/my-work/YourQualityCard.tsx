import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Loading, Skeleton, SkeletonLines, SkeletonText } from '@/shared/ui/Skeleton'
import { ScoreGauge } from './ScoreGauge'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { Inline, Note } from '@/shared/ui/Layout'

export function YourQualityCard({
  showScores,
  pending,
  rated,
  qavg,
  rangeLabel,
  onAll,
}: {
  showScores: boolean
  pending: boolean
  rated: QcEntry[]
  qavg: number | null
  rangeLabel: string
  onAll: () => void
}) {
  return (
    <Card padded>
      <Label>Your quality</Label>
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
            <Skeleton className="h-[84px] w-[120px] rounded-t-full" />
            <SkeletonText className="w-40" />
          </Inline>
          <SkeletonLines lines={8} className="h-[298px]" />
        </Loading>
      ) : rated.length && qavg !== null ? (
        <>
          <Inline gap={12} className="mt-2 mb-2.5 mx-0">
            <ScoreGauge value={qavg} />
            <span className="text-muted-foreground">
              from {rated.length} checks · {rangeLabel}
            </span>
          </Inline>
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
                    detail={`${x.crit} · ${x.order} · ${fmtDate(x.d)}`}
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
