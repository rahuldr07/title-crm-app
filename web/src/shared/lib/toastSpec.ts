type ToastTone = 'ok' | 'info' | 'warn' | 'err' | 'loading' | 'mini'

export interface ToastSpec {
  tone?: ToastTone
  title: string
  rec?: string
  text?: string
  action?: { label: string; on: () => void; undo?: boolean; quiet?: boolean }
  link?: { label: string; on: () => void }
  progress?: number
}

export function normalise(input: string | ToastSpec): Required<Pick<ToastSpec, 'tone' | 'title'>> & ToastSpec {
  const spec = typeof input === 'string' ? { title: input } : input
  return { ...spec, tone: spec.tone ?? 'ok' }
}

const BY_TONE: Record<ToastTone, number> = { ok: 4000, info: 5000, warn: 8000, mini: 2000, err: Infinity, loading: Infinity }

export function durationOf(spec: ToastSpec): number {
  if (spec.action?.undo) return 10000
  return BY_TONE[spec.tone ?? 'ok']
}

export function overflow(oldestFirst: { id: string | number; err: boolean }[], max: number): (string | number)[] {
  const extra = oldestFirst.length - max
  if (extra <= 0) return []
  const order = [...oldestFirst.filter((t) => !t.err), ...oldestFirst.filter((t) => t.err)]
  return order.slice(0, extra).map((t) => t.id)
}
