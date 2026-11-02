import { Refusal } from '@/shared/lib/refusal'
import {
  createContext,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { toast } from 'sonner'
import type { ConfirmSpec } from './Confirm'
import { createModalSlot, type ModalSpec } from './modalSlot'

export type { ModalSpec }

export interface Ask {
  id: number
  spec: ConfirmSpec
  opener: HTMLElement | null
  close: () => void
}

type Guard = RefObject<(() => boolean) | null>

interface UiValue {
  modal: ModalSpec | null
  asks: Ask[]
  guard: Guard
  openModal: (spec: ModalSpec) => void
  closeModal: () => void
  closeAll: () => void
  ask: (spec: ConfirmSpec, onDismiss?: () => void) => void
  confirmLeave: () => Promise<boolean>
  toast: (message: string) => void
}

const UiContext = createContext<UiValue | null>(null)

let nextAsk = 0

export const ModalGuard = createContext<Guard | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalSpec | null>(null)
  const [asks, setAsks] = useState<Ask[]>([])
  const guard = useRef<(() => boolean) | null>(null)
  const slot = useMemo(() => createModalSlot(setModal), [])

  const ask = useCallback((spec: ConfirmSpec, onDismiss?: () => void) => {
    const item: Ask = {
      id: (nextAsk += 1),
      spec,
      opener: document.activeElement instanceof HTMLElement ? document.activeElement : null,
      close: () => {
        setAsks((all) => all.filter((x) => x !== item))
        onDismiss?.()
      },
    }
    setAsks((all) => [...all, item])
  }, [])

  const confirmLeave = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        ask(
          {
            intent: 'loss',
            title: 'Leave without saving?',
            body: 'What you changed here has not been saved, and leaving drops it.',
            confirm: 'Leave without saving',
            cancel: 'Stay',
            onConfirm: () => resolve(true),
          },
          () => resolve(false),
        )
      }),
    [ask],
  )

  const closeModal = useCallback(() => {
    if (!guard.current?.()) return slot.close()
    void confirmLeave().then((leave) => {
      if (leave) slot.close()
    })
  }, [confirmLeave, slot])

  const closeAll = useCallback(() => {
    guard.current = null
    slot.close()
    for (const item of asks) item.close()
  }, [asks, slot])

  const value = useMemo<UiValue>(
    () => ({ modal, asks, guard, openModal: slot.open, closeModal, closeAll, ask, confirmLeave, toast }),
    [modal, asks, slot, closeModal, closeAll, ask, confirmLeave],
  )

  return <UiContext value={value}>{children}</UiContext>
}

export function useUi(): UiValue {
  const ctx = use(UiContext)
  if (!ctx) throw new Refusal('useUi must be used inside <UiProvider>')
  return ctx
}
