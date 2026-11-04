import type { ReactNode } from 'react'

export interface ModalSpec {
  title: string
  description?: ReactNode
  body: ReactNode
  footer?: ReactNode
  intent?: 'check' | 'override' | 'loss'
  size?: 'sm' | 'md' | 'lg'
  onClose?: () => void
}

export interface ModalSlot {
  open: (spec: ModalSpec) => void
  close: () => void
  current: () => ModalSpec | null
}

export function createModalSlot(show: (spec: ModalSpec | null) => void): ModalSlot {
  let held: ModalSpec | null = null
  const release = (): void => {
    const was = held
    held = null
    was?.onClose?.()
  }
  return {
    open: (spec) => {
      const was = held
      held = spec
      show(spec)
      if (was && was !== spec) was.onClose?.()
    },
    close: () => {
      show(null)
      release()
    },
    current: () => held,
  }
}
