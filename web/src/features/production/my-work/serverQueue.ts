import type { WireWorkItem } from '@/domain/assignment/assignment.api'

export interface QueueSummary {
  open: WireWorkItem[]
  behind: number
  done: number
}

export const isBehind = (i: WireWorkItem, at: Date): boolean => !!i.checkpoint_at && new Date(i.checkpoint_at) < at

export function summarise(items: readonly WireWorkItem[], at: Date): QueueSummary {
  const open = items
    .filter((i) => i.status !== 'finished')
    .sort((a, b) => (a.checkpoint_at ?? a.due_at).localeCompare(b.checkpoint_at ?? b.due_at))
  const behind = open.filter((i) => isBehind(i, at)).length
  return { open, behind, done: items.length - open.length }
}

export const workedFirst = <T>(open: readonly T[], worked: (item: T) => boolean): T[] =>
  [...open].sort((a, b) => Number(worked(b)) - Number(worked(a)))

export const statusWords = (code: string): string => {
  const words = code.replace(/_/g, ' ').replace(/\bqc\b/g, 'QC')
  return code.length <= 3 ? code.toUpperCase() : words.charAt(0).toUpperCase() + words.slice(1)
}
