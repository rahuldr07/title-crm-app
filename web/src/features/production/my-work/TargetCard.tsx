import { Meter } from '@/shared/ui/Bar'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { targetLine } from './myWork'

export function TargetCard({ done, target, checking, before = false }: { done: number; target: number | null; checking: boolean; before?: boolean }) {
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
