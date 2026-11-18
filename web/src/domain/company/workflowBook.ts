import { SCALE, STAGE_ACCESS, WAITING_ON, WAITS, type StageAccess, type WaitGrid, type WaitingOn } from '@/data/workflow'
import { persistedStore } from '@/shared/lib/persisted'
import { createStore, useStore } from '@/shared/lib/store'

type StatusRule = { needsReason: boolean; waitingOn: WaitingOn | null; retired: boolean }
export type SeedRules = {
  version: number
  statuses: Readonly<Partial<Record<string, StatusRule>>>
  waits: WaitGrid
  access: readonly StageAccess[]
  scale: readonly string[]
}

export const seedRules = persistedStore<SeedRules>('workflow', { version: 1, statuses: {}, waits: WAITS, access: STAGE_ACCESS, scale: SCALE })

export const ruleOf = (rules: SeedRules, code: string): StatusRule =>
  rules.statuses[code] ?? { needsReason: true, waitingOn: WAITING_ON[code] ?? null, retired: false }

type Book = { server: boolean; view: boolean; unread: boolean; manage: boolean }

const book = createStore<Book>({ server: false, view: false, unread: false, manage: false })

export const useWorkflowBook = (): Book => useStore(book)

export function setWorkflowBook(next: Book): void {
  const now = book.get()
  if (now.server !== next.server || now.view !== next.view || now.unread !== next.unread || now.manage !== next.manage) book.set(next)
}
