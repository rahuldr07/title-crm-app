import { useStageName } from '@/domain/company/naming'
import { Cell } from './FlexTable'
import { DataTable } from './DataTable'
import { markTone } from '@/domain/quality/quality'
import type { QcEntry } from '@/data/quality'
import { fmtDate } from '@/shared/lib/format'
import { cn } from '@/shared/lib/cn'

function Marks({ x, legend }: { x: QcEntry; legend?: boolean | undefined }) {
  const sep = legend ? ' · ' : '·'
  return (
    <>
      <div className="v mono">
        <span className={markTone(x.acc)}>{x.acc}</span>
        {sep}
        <span className={markTone(x.comp)}>{x.comp}</span>
        {sep}
        <span className={markTone(x.fmt)}>{x.fmt}</span>
      </div>
      {legend ? <div className="s">acc · comp · fmt</div> : null}
    </>
  )
}

export function RatingMarks({ x, label }: { x: QcEntry; label?: string | undefined }) {
  return (
    <Cell label={label}>
      <Marks x={x} />
    </Cell>
  )
}

export function RatingsTable({
  rows,
  legend,
  highlightDefectsOnly,
}: {
  rows: QcEntry[]
  legend?: boolean | undefined
  highlightDefectsOnly?: boolean | undefined
}) {
  const stageName = useStageName()
  const [date, order, stage, marks, by] = legend
    ? ([110, 140, 130, 120, 150] as const)
    : ([105, 150, 130, 110, 140] as const)

  return (
    <DataTable
      noun="ratings"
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
              { v: <span className="gr">{i + 1}</span>, mono: true },
              { v: fmtDate(x.d), mono: true, sort: +x.d },
              { v: x.order, mono: true, s: `${x.cl} · ${x.pr}` },
              { raw: <div className="v text-small">{stageName(x.stage)}</div>, sort: stageName(x.stage) },
              { raw: <Marks x={x} legend={legend} />, sort: x.acc + x.comp + x.fmt },
              {
                raw: <div className={cn('v text-small', tone)}>{x.note || 'clean — nothing raised'}</div>,
                s: x.note ? (x.crit ?? undefined) : undefined,
                sort: x.note ?? undefined,
              },
              { raw: <div className="v text-small">{x.byName}</div>, sort: x.byName },
            ],
          }
        })}
      emptyText="No ratings in this range. Widen the range, or check that this work goes through a QC stage."
    />
  )
}
