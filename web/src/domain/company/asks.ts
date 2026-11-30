import { refusal, type Actor } from '@/domain/auth/permissions'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from './companyStore'

export const ASKS = ['leave', 'fix', 'ot', 'swap', 'adv', 'loan', 'claim'] as const

export type Ask = (typeof ASKS)[number]

export const ASK_WORDS: Record<Ask, { label: string; hint: string; off: string }> = {
  leave: { label: 'Leave', hint: 'Time off, taken from the person’s leave balance.', off: 'leave requests' },
  fix: { label: 'Punch correction', hint: 'A check-in or check-out that was recorded wrong.', off: 'punch corrections' },
  ot: { label: 'Overtime', hint: 'A claim for time worked beyond the shift.', off: 'overtime claims' },
  swap: { label: 'Shift swap', hint: 'A colleague in the same department takes one of the person’s shifts.', off: 'shift swaps' },
  adv: { label: 'Salary advance', hint: 'Part of a month’s pay early, taken back from the payslips.', off: 'salary advances' },
  loan: { label: 'Loan', hint: 'A larger amount repaid over several months.', off: 'loan requests' },
  claim: { label: 'Expense claim', hint: 'Money the person spent for work, repaid with their pay.', off: 'expense claims' },
}

const EDITOR = 'people'

export const currentAsks = (): Record<Ask, boolean> => {
  const set = companyStore.get().asks ?? {}
  return Object.fromEntries(ASKS.map((k) => [k, set[k] !== false])) as Record<Ask, boolean>
}

export const useAsks = (): Record<Ask, boolean> => {
  const set = useStoreSlice(companyStore, (c) => c.asks)
  return Object.fromEntries(ASKS.map((k) => [k, set?.[k] !== false])) as Record<Ask, boolean>
}

export const askOff = (kind: Ask): string | null =>
  companyStore.get().asks?.[kind] === false ? `Your company has turned off ${ASK_WORDS[kind].off}. An admin can turn them back on in Settings.` : null

export function setAsk(actor: Actor, kind: Ask, on: boolean): string | null {
  const refused = refusal(actor, EDITOR, 'Changing what staff can ask for')
  if (refused) return refused
  companyStore.update((prev) => ({ ...prev, asks: { ...prev.asks, [kind]: on } }))
  return null
}
