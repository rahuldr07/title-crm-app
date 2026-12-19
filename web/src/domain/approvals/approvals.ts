import { monthLabel } from '@/shared/lib/format'
import type { UiVariant } from '@/shared/lib/appearance'

export type ApprovalKind = 'leave' | 'correction' | 'overtime' | 'swap' | 'compoff' | 'loan' | 'claim'

export const KIND_LABEL: Record<ApprovalKind, string> = {
  leave: 'Leave',
  correction: 'Attendance corrections',
  overtime: 'Overtime',
  swap: 'Shift swaps',
  compoff: 'Comp-offs',
  loan: 'Loans and advances',
  claim: 'Claims',
}

const MAIN_KIND_LABEL: Partial<Record<ApprovalKind, string>> = { correction: 'Punch corrections' }

export const kindLabel = (kind: ApprovalKind, ui: UiVariant): string => (ui === 'main' ? MAIN_KIND_LABEL[kind] : undefined) ?? KIND_LABEL[kind]

export const rowLabel = (row: Pick<ApprovalRow, 'kind' | 'label'>, ui: UiVariant): string => (ui === 'main' && row.kind === 'correction' ? 'Punch correction' : row.label)

export interface ApprovalRow {
  id: string
  kind: ApprovalKind
  whoId: string
  who: string
  label: string
  fact: string
  facts: [string, string][]
  note?: string
  flags: string[]
  clean: boolean
  mine: boolean
  decider?: string
  decide: (decision: 'approved' | 'declined', note?: string) => Promise<string | null>
}

export interface Approvals {
  waiting: ApprovalRow[]
  mine: ApprovalRow[]
}

export type Found = Omit<ApprovalRow, 'mine' | 'decider'>

const KINDS = Object.keys(KIND_LABEL)

const inKindOrder = (rows: ApprovalRow[]): ApprovalRow[] =>
  rows.map((r, i) => [r, i] as const).sort(([a, i], [b, j]) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || i - j).map(([r]) => r)

export function sorted(found: readonly (readonly [row: Found, place: 'waiting' | 'mine' | null])[], decider?: string): Approvals {
  const of = (place: 'waiting' | 'mine') =>
    inKindOrder(found.flatMap(([row, at]) => (at === place ? [{ ...row, mine: place === 'mine', ...(place === 'mine' && decider ? { decider } : {}) }] : [])))
  return { waiting: of('waiting'), mine: of('mine') }
}

export const fact = (label: string, text: string | null | undefined | false): [string, string][] => (text ? [[label, text]] : [])

export const firstPayslip = (today: Date): string => monthLabel(new Date(today.getFullYear(), today.getMonth() + 1, 1))
