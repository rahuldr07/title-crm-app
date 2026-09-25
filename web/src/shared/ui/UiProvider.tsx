import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { toast } from 'sonner'

export interface ModalSpec {
  title: string
  body: ReactNode
  footer?: ReactNode
}

interface UiValue {
  modal: ModalSpec | null
  openModal: (spec: ModalSpec) => void
  closeModal: () => void
  toast: (message: string) => void
}

const UiContext = createContext<UiValue | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalSpec | null>(null)
  const closeModal = useCallback(() => setModal(null), [])

  useEffect(() => {
    document.body.classList.toggle('modalopen', modal !== null)
    return () => document.body.classList.remove('modalopen')
  }, [modal])

  const value = useMemo<UiValue>(
    () => ({
      modal,
      openModal: setModal,
      closeModal,
      toast,
    }),
    [modal, closeModal],
  )

  return <UiContext value={value}>{children}</UiContext>
}

export function useUi(): UiValue {
  const ctx = use(UiContext)
  if (!ctx) throw new Error('useUi must be used inside <UiProvider>')
  return ctx
}
