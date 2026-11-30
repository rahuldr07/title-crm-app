import { ASSIGN_STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { Avatar } from '@/shared/ui/Avatar'

export function StageHolders({ order, nameOf, stageName, onPick }: { order: Order; nameOf: (id: string) => string; stageName: (key: string) => string; onPick?: ((stage: string) => void) | undefined }) {
  return (
    <span className="tf-owners">
      {ASSIGN_STAGES.map((stage) => {
        const held = order.a[stage]
        const name = held ? nameOf(held) : null
        return (
          <Avatar
            key={stage}
            small
            name={name}
            title={`${stageName(stage)}: ${name ?? 'nobody yet'}${onPick ? '. Change' : ''}`}
            onClick={
              onPick
                ? (e) => {
                    e.stopPropagation()
                    onPick(stage)
                  }
                : undefined
            }
          />
        )
      })}
    </span>
  )
}
