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
import { createModalSlot, type ModalSpec } from './modalSlot'

export type { ModalSpec }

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
  const slot = useMemo(() => createModalSlot(setModal), [])

  const confirmLeave = useCallback(
    () =>
      new Promise<boolean>((resolve) => {
        const layer: Layer = {
          title: 'Leave without saving?',
          body: (
            <>
              <p>What you changed here has not been saved, and leaving drops it.</p>
              <div className="mt-4.5 flex justify-end gap-2">
                <Btn variant="outline" onClick={() => layer.close()}>
                  Stay
                </Btn>
                <Btn
                  variant="destructive"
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
    if (!guard.current?.()) return slot.close()
    void confirmLeave().then((leave) => {
      if (leave) slot.close()
    })
  }, [confirmLeave, slot])

  const closeAll = useCallback(() => {
    guard.current = null
    slot.close()
    for (const layer of layers) layer.close()
  }, [layers, slot])

  const value = useMemo<UiValue>(
    () => ({ modal, layers, guard, openModal: slot.open, closeModal, closeAll, confirmLeave, toast }),
    [modal, layers, slot, closeModal, closeAll, confirmLeave],
  )

  return <UiContext value={value}>{children}</UiContext>
}

export function useUi(): UiValue {
  const ctx = use(UiContext)
  if (!ctx) throw new Error('useUi must be used inside <UiProvider>')
  return ctx
}
