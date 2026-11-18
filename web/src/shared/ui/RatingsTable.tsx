import { useStageName } from '@/domain/company/naming'
import { DataTable } from './DataTable'
import { markTone } from '@/domain/quality/quality'
import { scoreWord } from '@/domain/quality/quality.map'
import { useWorkflow } from '@/domain/company/workflow'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { cn } from '@/shared/lib/cn'
import { toneText } from './style'

export function RatingMarks({ x }: { x: QcEntry }) {
  const { scale } = useWorkflow()
  return (
    <span className={cn('font-mono tabular-nums', toneText[markTone(x.score)])}>
      {x.score} {scoreWord(x.score, scale)}
    </span>
  )
}

export function RatingsTable({
  rows,
  highlightDefectsOnly,
  loading = false,
}: {
  rows: QcEntry[]
  highlightDefectsOnly?: boolean | undefined
  loading?: boolean
}) {
  const stageName = useStageName()
  return (
    <DataTable
      noun="ratings"
      loading={loading}
      min={920}
      cols={[
        { l: 'Date', w: 105, f: 0 },
        { l: 'Order', w: 150, f: 0 },
        { l: 'Stage', w: 130, f: 0 },
        { l: 'Score', w: 140, f: 0 },
        { l: 'What the rater said' },
        { l: 'Rated by', w: 140, f: 0 },
      ]}
      rows={[...rows]
        .sort((a, b) => b.d.getTime() - a.d.getTime())
        .map((x, i) => {
          const tone = x.note ? (x.defect ? 'bad' : highlightDefectsOnly ? undefined : 'warn') : 'gr'
          return {
            id: `${x.order}-${x.stage}-${i}`,
            c: [
              { v: fmtDate(x.d), sort: +x.d },
              { v: x.order, id: true, s: `${x.cl} · ${x.pr}` },
              { raw: <div className="text-13">{stageName(x.stage)}</div>, sort: stageName(x.stage) },
              { raw: <RatingMarks x={x} />, sort: x.score },
              {
                raw: <div className={cn('text-13', tone && toneText[tone])}>{x.note || 'clean — nothing raised'}</div>,
                sort: x.note ?? undefined,
              },
              { raw: <div className="text-13">{x.byName}</div>, sort: x.byName },
            ],
          }
        })}
      emptyText="No ratings in this range. Widen the range, or check that this work goes through a QC stage."
    />
  )
}
