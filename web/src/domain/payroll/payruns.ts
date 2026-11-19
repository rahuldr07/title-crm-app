import { currentStaff } from '@/domain/people/roster'
// eslint-disable-next-line no-restricted-imports -- a run closed in the seed keeps the seed pay settings and overtime it was approved with
import { ATT, OT, PAYCFG, PAYMONTHS, PAYRUNS, RUNSTATE, type Overtime } from '@/data/hrms'
// eslint-disable-next-line no-restricted-imports -- a run closed in the seed keeps the seed roster it was approved with
import { STAFF } from '@/data/people'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { MONTHS, monthLabel, usDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { currentPayCfg } from '@/domain/company/company'
import { currentOvertime } from './overtime'
// eslint-disable-next-line no-restricted-imports -- a run closed in the seed keeps the seed loans and repayments it was approved with
import { LOANPAYMENTS, LOANS } from '@/data/loans'
import { currentLoanPayments, currentLoans } from '@/domain/loans/loanStore'
import { liveRow, type MonthRow } from '@/domain/attendance/month'
import type { ChipKind, LoanPayment, LoanRecord, PayConfig, PayRun, Person, RunState } from '@/data/types'
import { refusal } from '@/domain/auth/permissions'

const PAYROLL_RUNNER = 'pricing'

type MonthDays = Record<string, MonthRow>

interface Kept {
  cfg: PayConfig
  staff: Person[]
  ot: Overtime[]
  loans: LoanRecord[]
  payments: LoanPayment[]
  att: MonthDays
}

export interface RunRecord extends PayRun {
  kept?: Kept
  att?: MonthDays
}

export const runClosed = (state: RunState | undefined) => state === 'approved' || state === 'paid'

const SEED_KEPT: Omit<Kept, 'att'> = { cfg: PAYCFG, staff: STAFF, ot: OT, loans: LOANS, payments: LOANPAYMENTS }

const SEED: Record<string, RunRecord> = Object.fromEntries(
  Object.entries(PAYRUNS).map(([mn, run]) => [mn, runClosed(run.state) ? { ...run, kept: { ...SEED_KEPT, att: ATT[mn] ?? {} } } : { ...run }]),
)

const store = persistedStore<Record<string, RunRecord>>('payruns', SEED)

export const useRuns = (): Record<string, RunRecord> => useStore(store)

export const runOf = (mn: string): RunRecord | undefined => store.get()[mn]

export const payCfgOf = (mn: string): PayConfig => runOf(mn)?.kept?.cfg ?? currentPayCfg()

const liveDays = (mn: string): MonthDays =>
  Object.fromEntries(currentStaff().flatMap((p) => {
    const row = liveRow(p, mn)
    return row ? [[p.id, row] as const] : []
  }))

const heldDays = (run: RunRecord | undefined): MonthDays | undefined => run?.kept?.att ?? run?.att

export const attendanceOf = (mn: string, p: Pick<Person, 'id' | 'doj'>): MonthRow | undefined => {
  const held = heldDays(runOf(mn))
  return held ? held[p.id] : (liveRow(p, mn) ?? undefined)
}

export const LATEST_PAY_MONTH: string = PAYMONTHS.at(-1) ?? ''

const monthNo = (mn: string): number => {
  const [m, y] = mn.split(' ')
  return Number(y) * 12 + MONTHS.indexOf(m ?? '')
}

export function payMonthNote(d: Date): string | null {
  const mn = monthLabel(d)
  const run = runOf(mn)
  if (heldDays(run)) return `${mn} pay is already ${runClosed(run?.state) ? 'approved' : 'locked'}, so no payslip takes these days`
  if (PAYMONTHS.includes(mn)) return null
  return monthNo(mn) > monthNo(LATEST_PAY_MONTH)
    ? `${mn} has no pay run yet, so no payslip shows these days yet`
    : `${mn} is before this payroll register, so no payslip shows these days`
}

export const runIn = (runs: Record<string, RunRecord>, mn: string): RunRecord =>
  runs[mn] ?? { m: mn, state: 'draft', published: false, by: null, at: null }

const PUBLISHED: [string, ChipKind, string] = ['Published', 'v', 'Payslips published and the bank file generated.']

export const monthNote = (month: string, state: RunState): string =>
  state === 'draft'
    ? `Moves with leave and correction decisions until ${month} payroll locks.`
    : state === 'locked'
      ? `Locked by ${month} payroll.`
      : `Closed with ${month} payroll.`

export const runStateOf = (state: RunState): [label: string, kind: ChipKind, note: string] =>
  state === 'paid' ? PUBLISHED : (RUNSTATE[state] ?? [state, 'n', ''])

export function setRunState(actor: Pick<Person, 'id' | 'r' | 'n'>, mn: string, to: RunState): string | null {
  const refused = refusal(actor, PAYROLL_RUNNER, 'Moving a pay run on')
  if (refused) return refused
  if (to === 'draft' && runClosed(runOf(mn)?.state)) return `${mn} is approved. An approved month cannot be reopened. Correct it with an adjustment next month.`
  const by = actor.n
  store.update((prev) => {
    const run = prev[mn]
    if (!run) return prev
    const next: RunRecord = { ...run, state: to, published: run.published || to === 'paid' }
    if (to === 'draft') delete next.att
    if (to === 'approved') {
      next.by = by
      next.at = usDate(now())
    }
    if (to === 'locked' && !run.att) next.att = liveDays(mn)
    if (runClosed(to) && !run.kept) {
      next.kept = {
        cfg: currentPayCfg(),
        staff: currentStaff(),
        ot: currentOvertime(),
        loans: currentLoans(),
        payments: currentLoanPayments(),
        att: run.att ?? liveDays(mn),
      }
    }
    return { ...prev, [mn]: next }
  })
  return null
}
