import type { ReactNode } from 'react'
import type { ConfirmReason } from '@/shared/lib/confirmGate'
import { useUi } from './UiProvider'

export interface ConfirmSpec {
  intent: 'check' | 'override' | 'loss'
  title: string
  body: ReactNode
  facts?: [string, string][]
  confirm: string
  cancel: string
  reason?: ConfirmReason
  typeToConfirm?: string
  blocked?: string | undefined
  onConfirm: (reason?: string) => void | Promise<void>
  focusAfter?: () => HTMLElement | null
}

export function useConfirm(): (spec: ConfirmSpec) => void {
  const { ask } = useUi()
  return (spec) => ask(spec)
}
