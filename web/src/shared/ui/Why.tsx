import { Icon } from '@/shared/ui/Icon'
import type { ReactNode } from 'react'

export function Why({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="tf-why">
      <Icon name="lock" />
      <span>{children}</span>
    </div>
  )
}
