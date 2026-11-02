import { normalise, type ToastSpec } from '@/shared/lib/toastSpec'

export type ToastInput = string | ToastSpec
type Progress = (value: number, rec?: string) => void

export interface Toast {
  (input: ToastInput): void
  promise: <T>(
    work: Promise<T> | ((progress: Progress) => Promise<T>),
    o: { loading: ToastInput; success: (value: T) => ToastInput; error: (reason: unknown) => ToastInput },
  ) => Promise<T>
  progress: (id: number, value: number, rec?: string) => void
}

let next = 0
let ink: Promise<typeof import('./InkToast')> | undefined
const live = new Map<number, ToastSpec>()

function show(id: number, spec: ToastSpec): void {
  live.set(id, spec)
  ink ??= import('./InkToast')
  void ink.then((m) => m.showInk(id, spec, () => live.delete(id)))
}

export const toast: Toast = Object.assign(
  (input: ToastInput): void => show((next += 1), normalise(input)),
  {
    progress: (id: number, value: number, rec?: string) => {
      const spec = live.get(id)
      if (spec) show(id, { ...spec, progress: value, ...(rec ? { rec } : {}) })
    },
    promise: <T>(
      work: Promise<T> | ((progress: Progress) => Promise<T>),
      o: { loading: ToastInput; success: (value: T) => ToastInput; error: (reason: unknown) => ToastInput },
    ): Promise<T> => {
      const id = (next += 1)
      show(id, { ...normalise(o.loading), tone: 'loading' })
      const p = typeof work === 'function' ? work((value, rec) => toast.progress(id, value, rec)) : work
      p.then(
        (value) => {
          if (live.has(id)) show(id, normalise(o.success(value)))
        },
        (reason: unknown) => {
          if (live.has(id)) show(id, { ...normalise(o.error(reason)), tone: 'err' })
        },
      )
      return p
    },
  },
)
