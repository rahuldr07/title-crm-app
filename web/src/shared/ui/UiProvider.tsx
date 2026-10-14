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
import { Btn } from './Button'

export interface ModalSpec {
  title: string
  body: ReactNode
  footer?: ReactNode
}

interface Layer extends ModalSpec {
  close: () => void
}

type Guard = RefObject<(() => boolean) | null>

interface UiValue {
  modal: ModalSpec | null
  layers: Layer[]
  guard: Guard
  openModal: (spec: ModalSpec) => void
  closeModal: () => void
  closeAll: () => void
  confirmLeave: () => Promise<boolean>
  toast: (message: string) => void
}

const UiContext = createContext<UiValue | null>(null)

export const ModalGuard = createContext<Guard | null>(null)

export function UiProvider({ children }: { children: ReactNode }) {
  const [modal, setModal] = useState<ModalSpec | null>(null)
  const [layers, setLayers] = useState<Layer[]>([])
  const guard = useRef<(() => boolean) | null>(null)

  const confirmLeave = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        const layer: Layer = {
          title: 'Leave without saving?',
          body: (
            <>
              <p>What you changed here has not been saved, and leaving drops it.</p>
              <div className="mt-4.5 flex justify-end gap-2">
                <Btn variant="ghost" onClick={() => layer.close()}>
                  Stay
                </Btn>
                <Btn
                  variant="danger"
                  onClick={() => {
                    setLayers((all) => all.filter((l) => l !== layer))
                    resolve(true)
                  }}
                >
                  Leave
                </Btn>
              </div>
            </>
          ),
          close: () => {
            setLayers((all) => all.filter((l) => l !== layer))
            resolve(false)
          },
        }
        setLayers((all) => [...all, layer])
      }),
    [],
  )

  const closeModal = useCallback(() => {
    if (!guard.current?.()) return setModal(null)
    void confirmLeave().then((leave) => {
      if (leave) setModal(null)
    })
  }, [confirmLeave])

  const closeAll = useCallback(() => {
    guard.current = null
    setModal(null)
    for (const layer of layers) layer.close()
  }, [layers])

  const value = useMemo<UiValue>(
    () => ({ modal, layers, guard, openModal: setModal, closeModal, closeAll, confirmLeave, toast }),
    [modal, layers, closeModal, closeAll, confirmLeave],
  )

  return <UiContext value={value}>{children}</UiContext>
}

export function useUi(): UiValue {
  const ctx = use(UiContext)
  if (!ctx) throw new Error('useUi must be used inside <UiProvider>')
  return ctx
}
