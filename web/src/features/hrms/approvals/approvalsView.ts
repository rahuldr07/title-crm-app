import { KIND_LABEL, kindLabel, type ApprovalKind, type ApprovalRow } from '@/domain/approvals/approvals'
import type { UiVariant } from '@/shared/lib/appearance'

export const KIND_NOUN: Record<ApprovalKind, string> = {
  leave: 'leave',
  correction: 'correction',
  overtime: 'overtime',
  swap: 'swap',
  compoff: 'comp-off',
  loan: 'loan',
  claim: 'claim',
}

export const kindsIn = (rows: readonly ApprovalRow[]): [ApprovalKind, number][] =>
  (Object.keys(KIND_LABEL) as ApprovalKind[]).flatMap((k) => {
    const n = rows.filter((r) => r.kind === k).length
    return n ? [[k, n] as [ApprovalKind, number]] : []
  })

export const cleanOf = (rows: readonly ApprovalRow[]): ApprovalRow[] => rows.filter((r) => r.clean)

export const nextFocus = (index: number, count: number): number | null => (index < count ? index : count ? count - 1 : null)

export const waitingText = (n: number): string =>
  n === 0 ? 'Nothing is waiting for you.' : n === 1 ? '1 request is waiting for you.' : `${n} requests are waiting for you.`

export const decidedText = (row: Pick<ApprovalRow, 'who' | 'label' | 'fact'>, note?: string): string =>
  `${row.who} · ${row.label} · ${row.fact}${note ? ` · “${note}”` : ''}`

export function cleanLabel(rows: readonly ApprovalRow[], ui: UiVariant = 'reference'): string {
  const kinds = kindsIn(rows)
  const [only] = kinds
  return kinds.length === 1 && only ? `Approve ${rows.length} ${kindLabel(only[0], ui).toLowerCase()}` : `Approve ${rows.length}: ${kinds.map(([k, n]) => `${n} ${KIND_NOUN[k]}`).join(', ')}`
}
