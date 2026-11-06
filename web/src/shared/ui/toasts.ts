import { log } from '@/shared/lib/log'
import { normalise, type ToastSpec } from '@/shared/lib/toastSpec'

export type ToastInput = string | ToastSpec
type Progress = (value: number, rec?: string) => void
type Show = (id: number, spec: ToastSpec, forget: () => void) => void | Promise<void>
type Load = () => Promise<{ showInk: Show; clearInk?: () => void }>

export interface Toast {
  (input: ToastInput): void
  promise: <T>(
    work: Promise<T> | ((progress: Progress) => Promise<T>),
    o: { loading: ToastInput; success: (value: T) => ToastInput; error: (reason: unknown) => ToastInput },
  ) => Promise<T>
  progress: (id: number, value: number, rec?: string) => void
  clear: () => void
}

const WAITING = 20
const REFUSAL = /needs (the “[^”]+” capability|permission to )/

export const isRefusal = (spec: ToastSpec): boolean => REFUSAL.test(`${spec.title} ${spec.text ?? ''}`)

export function createToast(load: Load): Toast {
  let next = 0
  let waiting = 0
  let ink: ReturnType<Load> | undefined
  const live = new Map<number, ToastSpec>()

  const show = (id: number, spec: ToastSpec): void => {
    if (import.meta.env.DEV && isRefusal(spec)) throw new Error(`A refusal belongs inline, not in a toast: ${spec.title}`)
    if (waiting >= WAITING) return
    waiting += 1
    live.set(id, spec)
    ink ??= load()
    ink.then(
      (m) => {
        waiting -= 1
        void m.showInk(id, spec, () => live.delete(id))
      },
      (reason: unknown) => {
        waiting -= 1
        ink = undefined
        live.delete(id)
        log.error('The toaster could not load', reason)
      },
    )
  }

  const progress = (id: number, value: number, rec?: string): void => {
    const spec = live.get(id)
    if (spec) show(id, { ...spec, progress: value, ...(rec ? { rec } : {}) })
  }

  const toast = (input: ToastInput): void => show((next += 1), normalise(input))

  const promise: Toast['promise'] = (work, o) => {
    const id = (next += 1)
    show(id, { ...normalise(o.loading), tone: 'loading' })
    const p = typeof work === 'function' ? work((value, rec) => progress(id, value, rec)) : work
    p.then(
      (value) => {
        if (live.has(id)) show(id, normalise(o.success(value)))
      },
      (reason: unknown) => show(live.has(id) ? id : (next += 1), { ...normalise(o.error(reason)), tone: 'err' }),
    )
    return p
  }

  const clear = (): void => {
    live.clear()
    void ink?.then((m) => m.clearInk?.(), () => undefined)
  }

  return Object.assign(toast, { progress, promise, clear })
}

export const toast = createToast(() => import('./InkToast'))
