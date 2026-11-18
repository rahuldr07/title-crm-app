import { Btn } from '@/shared/ui/Button'
import { Card, CardBody } from '@/shared/ui/Card'
import { Zone } from '@/shared/ui/Zone'
import { WorkButton } from '@/shared/ui/WorkButton'
import { STAGE_LABEL, type WireStageCode } from '@/domain/assignment/assignment.api'
import { istText } from '@/domain/orders/orders.map'
import type { Order } from '@/data/types'

export function WorkingNow({ order, stage, checkpoint, onOpen }: { order: Order; stage: WireStageCode; checkpoint: string | null; onOpen: () => void }) {
  return (
    <Card className="tf-panel--now">
      <CardBody>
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
                    {istText(checkpoint)} <Zone z="IST" />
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
      </CardBody>
    </Card>
  )
}
