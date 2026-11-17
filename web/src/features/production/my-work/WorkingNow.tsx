import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Zone } from '@/shared/ui/Zone'
import { WorkButton } from '@/shared/ui/WorkButton'
import { fmtDT, toIst } from '@/shared/lib/format'
import { STAGE_LABEL, type WireStageCode } from '@/domain/assignment/assignment.api'
import { etWall } from '@/domain/orders/orders.map'
import type { Order } from '@/data/types'

export function WorkingNow({ order, stage, checkpoint, onOpen }: { order: Order; stage: WireStageCode; checkpoint: string | null; onOpen: () => void }) {
  return (
    <Card className="tf-panel--now">
      <div className="tf-now">
        <div className="tf-now__main">
          <span className="tf-eyebrow">Working now</span>
          <div className="tf-now__order font-mono">{order.id}</div>
          <div>{[order.prop, order.co, order.st].filter(Boolean).join(', ') || '—'}</div>
        </div>
        <dl className="tf-now__facts">
          <div>
            <dt>Stage</dt>
            <dd>{STAGE_LABEL[stage]}</dd>
          </div>
          <div>
            <dt>Checkpoint</dt>
            <dd>
              {checkpoint ? (
                <>
                  {fmtDT(toIst(etWall(checkpoint)))} <Zone z="IST" />
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
        <div className="tf-now__actions">
          <WorkButton order={order} stage={stage} />
          <Btn variant="outline" size="sm" aria-label={`Go to ${order.id}`} onClick={onOpen}>
            Open
          </Btn>
        </div>
      </div>
    </Card>
  )
}
