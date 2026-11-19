import { Meter } from '@/shared/ui/Bar'
import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { targetLine } from './myWork'

export function TargetCard({ done, target, checking }: { done: number; target: number | null; checking: boolean }) {
  return (
    <Card padded>
      <div className="grid gap-3">
        <Kpis>
          <Kpi title={checking ? 'Checked today' : 'Finished today'} value={done} detail={target === null ? undefined : `of ${target}`} />
        </Kpis>
        {target ? <Meter value={done} max={target} /> : null}
        <p className="m-0 text-13 text-ink2">{targetLine(done, target)}</p>
      </div>
    </Card>
  )
}
