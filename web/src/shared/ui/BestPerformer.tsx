import { useStageName } from '@/domain/company/naming'
import { goalText, keysOf, labelOf, measuresOf, measureText, monthText, TARGET, type Measure } from '@/domain/performance/perfModel'
import { useBestPerformer } from '@/shared/hooks/useBestPerformer'
import { share } from '@/shared/lib/share'
import { BarList } from './BarCharts'
import { Card, CardHead } from './Card'
import { SkeletonLines } from './Skeleton'

const scale = (k: Measure, v: number) => (k === 'qc' ? v * 20 : v)

function Ring({ score }: { score: number }) {
  const r = 40
  const len = 2 * Math.PI * r
  return (
    <svg viewBox="0 0 100 100" className="size-24 shrink-0" role="img" aria-label={`Score ${score.toFixed(1)} out of 100`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface3)" strokeWidth="10" />
      <circle cx="50" cy="50" r={r} fill="none" stroke="var(--primary)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(share(score, 100) / 100) * len} ${len}`} transform="rotate(-90 50 50)" />
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" fill="var(--foreground)" style={{ font: 'var(--weight-semibold) var(--text-lg) var(--font-sans)' }}>
        {score.toFixed(1)}
      </text>
    </svg>
  )
}

export function BestPerformer() {
  const { loading, winner } = useBestPerformer()
  const nm = useStageName()
  if (loading) {
    return (
      <Card padded>
        <SkeletonLines lines={4} />
      </Card>
    )
  }
  if (!winner) return null
  const m = measuresOf(winner.r)
  return (
    <Card padded>
      <CardHead title="Best performer of the month" eyebrow={monthText(winner.month)} />
      <div className="flex flex-wrap items-center gap-4">
        <Ring score={winner.score} />
        <div className="min-w-0">
          <p className="text-lg font-semibold text-(--heading)">★ {winner.m.n}</p>
          <p className="text-13 text-ink2">
            {nm(winner.m.stage)} · score {winner.score.toFixed(1)} / 100 · {winner.r.completed} orders completed
          </p>
        </div>
      </div>
      <div className="mt-3">
        <BarList
          label={`How ${winner.m.n} scored`}
          max={100}
          rows={keysOf(winner.r).map((k) => ({
            id: k,
            label: labelOf(winner.m.stage, k, nm),
            sub: goalText(k),
            segs: [{ tone: 'accent' as const, value: scale(k, m[k] ?? 0) }],
            mark: scale(k, TARGET[k]),
            value: measureText(k, m[k]),
          }))}
        />
      </div>
      <p className="mt-2 text-13 text-ink2">Everyone in the company sees the same winner. A tie goes to whoever completed more orders.</p>
    </Card>
  )
}
