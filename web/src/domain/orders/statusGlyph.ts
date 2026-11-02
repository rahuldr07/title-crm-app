import type { StatusMap } from '@/data/types'

export type StatusGlyph = { kind: 'step'; n: number } | { kind: 'pause' } | { kind: 'done' } | { kind: 'canceled' }

const STEP: Record<string, number> = { search: 1, wip: 1, sq: 2, typing: 3, tqc: 4, rts: 5, upload: 6 }

export function statusGlyph(code: string, map: StatusMap): StatusGlyph {
  const n = STEP[code]
  if (n) return { kind: 'step', n }
  if (code === 'sent') return { kind: 'done' }
  if (code === 'canc' || code === 'canceled') return { kind: 'canceled' }
  if (code in map) return { kind: 'pause' }
  throw new Error(`No glyph for the unknown status ${code}`)
}
