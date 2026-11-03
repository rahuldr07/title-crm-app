import { useStageName } from '@/domain/company/naming'
import { DataTable } from './DataTable'
import { markTone } from '@/domain/quality/quality'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { cn } from '@/shared/lib/cn'
import { toneText } from './style'

function Marks({ x, legend }: { x: QcEntry; legend?: boolean | undefined }) {
  const sep = legend ? ' · ' : '·'
  return (
    <>
      <div className="font-mono tabular-nums">
        <span className={toneText[markTone(x.acc)]}>{x.acc}</span>
        {sep}
        <span className={toneText[markTone(x.comp)]}>{x.comp}</span>
        {sep}
        <span className={toneText[markTone(x.fmt)]}>{x.fmt}</span>
      </div>
      {legend ? <div className="tf-cell-sub">acc · comp · fmt</div> : null}
    </>
  )
}

export function RatingMarks({ x }: { x: QcEntry }) {
  return <Marks x={x} />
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
    ? ([110, 140, 130, 120, 150] as const)
    : ([105, 150, 130, 110, 140] as const)

  return (
    <DataTable
      noun="ratings"
      loading={loading}
      min={legend ? 1000 : 920}
      cols={[
        { l: '#', w: 40, f: 0, sort: false },
        { l: 'Date', w: date, f: 0 },
        { l: 'Order', w: order, f: 0 },
        { l: 'Stage', w: stage, f: 0 },
        { l: 'Marks', w: marks, f: 0 },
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
              { v: i + 1, mono: true },
              { v: fmtDate(x.d), mono: true, sort: +x.d },
              { v: x.order, mono: true, s: `${x.cl} · ${x.pr}` },
              { raw: <div className="text-13">{stageName(x.stage)}</div>, sort: stageName(x.stage) },
              { raw: <Marks x={x} legend={legend} />, sort: x.acc + x.comp + x.fmt },
              {
                raw: <div className={cn('text-13', tone && toneText[tone])}>{x.note || 'clean — nothing raised'}</div>,
                s: x.note ? (x.crit ?? undefined) : undefined,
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
