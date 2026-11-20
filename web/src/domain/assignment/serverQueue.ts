import type { WireWorkItem } from '@/domain/assignment/assignment.api'

export interface QueueSummary {
  open: WireWorkItem[]
  behind: number
  done: number
}

const isBehind = (i: WireWorkItem, at: Date): boolean => !!i.checkpoint_at && new Date(i.checkpoint_at) < at

export function summarise(items: readonly WireWorkItem[], at: Date): QueueSummary {
  const open = items
    .filter((i) => i.status !== 'finished')
    .sort((a, b) => (a.checkpoint_at ?? a.due_at).localeCompare(b.checkpoint_at ?? b.due_at))
  const behind = open.filter((i) => isBehind(i, at)).length
  return { open, behind, done: items.length - open.length }
}

export function nextNumber(open: readonly Pick<WireWorkItem, 'number'>[], current: string): string | null {
  const numbers = [...new Set(open.map((i) => i.number))]
  return numbers.slice(numbers.indexOf(current) + 1).find((n) => n !== current) ?? numbers.find((n) => n !== current) ?? null
}
