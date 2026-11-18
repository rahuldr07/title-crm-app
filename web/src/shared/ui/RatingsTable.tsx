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
  legend,
  highlightDefectsOnly,
  loading = false,
}: {
  rows: QcEntry[]
  legend?: boolean | undefined
  highlightDefectsOnly?: boolean | undefined
  loading?: boolean
}) {
  const stageName = useStageName()
  const [date, order, stage, marks, by] = legend
    ? ([110, 140, 130, 140, 150] as const)
    : ([105, 150, 130, 140, 140] as const)

  return (
    <DataTable
      noun="ratings"
      loading={loading}
      min={legend ? 1000 : 920}
      cols={[
        { l: 'Date', w: date, f: 0 },
        { l: 'Order', w: order, f: 0 },
        { l: 'Stage', w: stage, f: 0 },
        { l: 'Score', w: marks, f: 0 },
        { l: 'What the rater said' },
        { l: 'Rated by', w: by, f: 0 },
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
