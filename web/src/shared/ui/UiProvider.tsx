import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import type { ConfirmSpec } from './Confirm'
import { createModalSlot, type ModalSpec } from './modalSlot'
import { toast, type Toast } from './toasts'
import { createHolds } from '@/shared/lib/holds'
import { useSession } from '@/domain/auth/SessionProvider'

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
  toast: Toast
  busy: boolean
  hold: () => () => void
}

const UiContext = createContext<UiValue | null>(null)

let nextAsk = 0

const inDialog = (t: EventTarget | null): boolean => t instanceof Element && t.closest('[role="dialog"], [role="alertdialog"]') !== null

let pressedInDialog = -Infinity

function notePress(e: PointerEvent): void {
  if (inDialog(e.target)) pressedInDialog = e.timeStamp
}

function holdPageBeneath(): void {
  if (performance.now() - pressedInDialog > 1000) return
  const stop = (e: Event) => {
    if (inDialog(e.target)) return
    e.preventDefault()
    e.stopPropagation()
  }
  const kinds = ['click', 'pointerdown', 'pointerup'] as const
  for (const k of kinds) window.addEventListener(k, stop, true)
  window.setTimeout(() => {
    for (const k of kinds) window.removeEventListener(k, stop, true)
  }, 400)
}

export const ModalGuard = createContext<Guard | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalSpec | null>(null)
  const [asks, setAsks] = useState<Ask[]>([])
  const guard = useRef<(() => boolean) | null>(null)
  const [busy, setBusy] = useState(false)
  const holds = useMemo(() => createHolds(setBusy), [])
  const hold = holds.hold
  const slot = useMemo(() => createModalSlot(setModal), [])
  const { me, authState } = useSession()
  const signedIn = authState === 'authenticated' || authState === 'demo' || authState === 'locked'
  const who = signedIn ? me.id : null
  const [seen, setSeen] = useState(who)
  if (seen !== who) {
    setSeen(who)
    setAsks([])
  }

  useEffect(() => {
    window.addEventListener('pointerdown', notePress, true)
    return () => window.removeEventListener('pointerdown', notePress, true)
  }, [])

  useEffect(() => {
    toast.clear()
    guard.current = null
    holds.reset()
    slot.close()
  }, [who, holds, slot])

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
    if (!guard.current?.()) {
      holdPageBeneath()
      return slot.close()
    }
    void confirmLeave().then((leave) => {
      if (leave) slot.close()
    })
  }, [confirmLeave, slot])

  const closeAll = useCallback(() => {
    guard.current = null
    holds.reset()
    slot.close()
    for (const item of asks) item.close()
  }, [asks, slot, holds])

  const value = useMemo<UiValue>(
    () => ({ modal, asks, guard, openModal: slot.open, closeModal, closeAll, ask, confirmLeave, toast, busy, hold }),
    [modal, asks, slot, closeModal, closeAll, ask, confirmLeave, busy, hold],
  )

  return <UiContext value={value}>{children}</UiContext>
}

export function useModalHold(on: boolean | undefined): boolean {
  const ui = use(UiContext)
  const inModal = use(ModalGuard) !== null
  const hold = ui?.hold
  useEffect(() => (on && inModal && hold ? hold() : undefined), [on, inModal, hold])
  return inModal && !on && !!ui?.busy
}

export function useUi(): UiValue {
  const ctx = use(UiContext)
  if (!ctx) throw new Error('useUi must be used inside <UiProvider>')
  return ctx
}
