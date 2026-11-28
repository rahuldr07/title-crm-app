import { Meter } from '@/shared/ui/Bar'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { targetLine } from './myWork'

export function TargetCard({ done, target, checking, before = false }: { done: number; target: number | null; checking: boolean; before?: boolean }) {
  if (before && !done && target)
    return (
      <Kpis label="Today’s target">
        <Kpi title="Target today" value={target} detail={checking ? 'to check' : 'to finish'} />
      </Kpis>
    )
  const title = checking ? 'Checked today' : 'Finished today'
  if (!target)
    return (
      <Kpis label="Today’s target">
        <Kpi title={title} value={done} detail={targetLine(done, target)} />
      </Kpis>
    )
  const left = Math.max(target - done, 0)
  const pct = Math.min(100, Math.round((done / target) * 100))
  return (
    <Kpis label="Today’s target">
      <Kpi title={title} value={`${done} / ${target}`} detail={checking ? 'Daily check target' : 'Daily target'} />
      <Kpi title="Remaining" value={left} tone={left ? 'warn' : undefined} detail={left ? `${checking ? 'Checks' : 'Stages'} to reach the target` : 'Nothing left to reach it'} />
      <Kpi
        title="Target reached"
        value={`${pct}%`}
        tone={left ? undefined : 'ok'}
        detail={
          <span className="grid gap-1.5">
            <Meter value={done} max={target} />
            {left ? null : targetLine(done, target)}
          </span>
        }
      />
    </Kpis>
  )
}
