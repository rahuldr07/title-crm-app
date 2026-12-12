import { useVariant } from '@/shared/lib/appearance'
import { Meter } from '@/shared/ui/Bar'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { targetLine } from './myWork'

function OriginalTargetCard({ done, target, checking, before }: { done: number; target: number | null; checking: boolean; before: boolean }) {
  if (before && !done && target)
    return (
      <Card padded>
        <Kpis>
          <Kpi title="Target today" value={target} detail={checking ? 'to check' : 'to finish'} />
        </Kpis>
      </Card>
    )
  return (
    <Card padded>
      <div className="grid gap-3">
        <Kpis>
          <Kpi title={checking ? 'Checked today' : 'Finished today'} value={done} detail={target ? `of ${target}` : undefined} />
        </Kpis>
        {target ? <Meter value={done} max={target} /> : null}
        <p className="m-0 text-13 text-ink2">{targetLine(done, target)}</p>
      </div>
    </Card>
  )
}

export function TargetCard({ done, target, checking, before = false }: { done: number; target: number | null; checking: boolean; before?: boolean }) {
  if (useVariant() !== 'reference') return <OriginalTargetCard done={done} target={target} checking={checking} before={before} />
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
      <Kpi title={title} value={`${done} / ${target}`} detail={checking ? 'Daily QC target' : 'Daily target'} />
      <Kpi title="Remaining" value={left} tone={left ? 'warn' : undefined} detail={left ? `${checking ? 'Checks' : 'Stages'} to reach target` : 'Nothing left to reach it'} />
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
