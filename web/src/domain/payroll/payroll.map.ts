import { inr2 } from '@/domain/company/money'
import { PAY_WORDS } from './payWords'
import { MONTHS } from '@/shared/lib/format'
import type { ChipKind } from '@/data/types'
import type { CsvRow } from '@/shared/lib/csv'
import type { Entry, PreviewBody, SettingsBody, SettlementBody, WireForm138, WireLine, WirePayslip, WireRun, WireSettings, WireStructure } from './payroll.api'

export const num = (v: string): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export const rupees = (v: string): string => inr2(num(v))

export const signedRupees = (v: string): string => {
  const n = num(v)
  return n < 0 ? `−${inr2(Math.abs(n))}` : inr2(n)
}

const daysText = (v: string): string => String(num(v))

export function monthName(key: string): string {
  const [y, m] = key.split('-')
  const label = MONTHS[Number(m) - 1]
  return label && y ? `${label} ${y}` : key
}

const WARNING_TEXT: Record<string, string> = {
  basic_lifted_to_wage_floor: 'Basic was raised to half the pay for the Labour Code floor.',
  missing_punches: 'Some days have an unpaired punch and were counted as worked.',
  no_salary_set: 'No salary is set.',
  negative_net: 'Deductions are more than the pay, so net pay is below zero.',
}

const warningText = (code: string): string => WARNING_TEXT[code] ?? 'The server flagged something on this payslip that this screen has no wording for yet.'

export const warningsText = (codes: readonly string[]): string => codes.map(warningText).join(' ')

export const monthKeyOf = (day: string): string => day.slice(0, 7)

export function monthsBack(today: string, count: number): string[] {
  const [y, m] = today.split('-').map(Number)
  const out: string[] = []
  for (let i = 0; i < count; i++) {
    const index = (y ?? 1970) * 12 + ((m ?? 1) - 1) - i
    out.push(`${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`)
  }
  return out
}

const RUN_STATUS: Record<string, [label: string, kind: ChipKind, note: string]> = {
  draft: ['Draft', 'n', 'Live figures. They move as attendance, leave and salaries change, and nothing is committed until the run is approved.'],
  approved: ['Approved', 'r', 'Signed off and frozen. Payslips are built and their documents are being prepared, then the run can be published.'],
  published: ['Published', 'v', 'Payslips are released to each person and the statutory files can be drawn.'],
}

export const runStatus = (status: string): [string, ChipKind, string] => RUN_STATUS[status] ?? [status, 'n', '']

export const newestFirst = (runs: readonly WireRun[]): WireRun[] => [...runs].sort((a, b) => b.month.localeCompare(a.month))

export const runFor = (runs: readonly WireRun[], month: string): WireRun | undefined => runs.find((r) => r.month === month)

type Bag = Record<string, unknown>

function pick(bag: Bag | undefined, ...path: string[]): unknown {
  let at: unknown = bag
  for (const key of path) {
    if (typeof at !== 'object' || at === null) return undefined
    at = (at as Bag)[key]
  }
  return at
}

const factText = (bag: Bag | undefined, ...path: string[]): string => {
  const v = pick(bag, ...path)
  return typeof v === 'string' || typeof v === 'number' ? String(v) : '0'
}

const factBool = (bag: Bag | undefined, ...path: string[]): boolean => pick(bag, ...path) === true

export function dayFacts(p: Pick<WirePayslip, 'days'>): [string, string][] {
  const d = p.days
  return [
    ['Days in month', factText(d, 'calendar')],
    ['Days the pay is worked on', factText(d, 'basis')],
    ['Days present', factText(d, 'present')],
    ['Paid leave', daysText(factText(d, 'paid_leave'))],
    ['Unpaid leave', daysText(factText(d, 'unpaid_leave'))],
    ['Absent', daysText(factText(d, 'absent'))],
    ['Unpaid days', daysText(factText(d, 'lop'))],
    ['Days paid', daysText(factText(d, 'paid'))],
  ]
}

export interface Why {
  head: string
  detail: string
}

export function whyFigures(p: WirePayslip): Why[] {
  const s = p.statutory
  const out: Why[] = []
  const bps = Number(pick(p.structure, 'basic_bps'))
  if (Number.isFinite(bps)) {
    out.push({
      head: `Basic is ${bps / 100}% of your monthly cost to company`,
      detail: pick(p.structure, 'lifted_to_wage_floor') === true ? 'It was raised to half the pay, which the Labour Codes require as a floor.' : 'Set in the company’s pay structure. Everything statutory is worked out from it.',
    })
  }
  out.push({
    head: `Provident fund is ${rupees(factText(s, 'pf', 'employee'))} on a wage of ${rupees(factText(s, 'pf', 'epf_wage'))}`,
    detail: `The company adds ${rupees(factText(s, 'pf', 'employer_total'))}, of which ${rupees(factText(s, 'pf', 'eps'))} goes to the pension scheme.`,
  })
  out.push(
    factBool(s, 'esi', 'covered')
      ? { head: `ESI of ${rupees(factText(s, 'esi', 'employee'))} applies`, detail: `Wages of ${rupees(factText(s, 'esi', 'wages'))} are under the statutory limit for this contribution period.` }
      : { head: 'ESI does not apply', detail: 'Wages are above the statutory limit for this contribution period.' },
  )
  out.push({ head: `Professional tax of ${rupees(factText(s, 'pt', 'amount'))} for ${factText(s, 'pt', 'state')}`, detail: 'A state levy, taken once a month.' })
  out.push({
    head: `Income tax of ${rupees(factText(s, 'tds', 'monthly'))} under the ${factText(s, 'tds', 'regime')} regime, section ${factText(s, 'tds', 'section')}`,
    detail: `An annual tax of ${rupees(factText(s, 'tds', 'annual_tax'))} on ${rupees(factText(s, 'tds', 'taxable_income'))} taxable, less ${rupees(factText(s, 'tds', 'already_deducted'))} already deducted, spread over ${factText(s, 'tds', 'months_left')} months left.`,
  })
  return out
}

function linesRows(lines: readonly WireLine[]): [string, string][] {
  return lines.map((l) => [l.label, l.amount])
}

export function payslipCsv(p: WirePayslip, company: string): CsvRow[] {
  return [
    ['Payslip', company, monthName(p.month)],
    [],
    ['Employee', p.name],
    ['Employee ID', p.employee_code ?? ''],
    ['Department', p.departments.join(', ')],
    ...dayFacts(p),
    [],
    ['Earnings', 'Amount'],
    ...linesRows(p.earnings),
    ['Gross earnings', p.gross],
    [],
    ['Deductions', 'Amount'],
    ...linesRows(p.deductions),
    ['Total deductions', p.total_deductions],
    [],
    ...(p.reimbursements.length ? ([[PAY_WORDS.afterDed, String(num(p.net) - num(p.reimbursed))], [PAY_WORDS.claims, 'Amount'], ...linesRows(p.reimbursements)] as CsvRow[]) : []),
    [PAY_WORDS.paid, p.net],
    ['In words', p.net_in_words],
    [],
    ['Employer contributions', ''],
    ...linesRows(p.employer),
    [],
    ['Year to date gross', p.year_to_date.gross],
    ['Year to date deductions', p.year_to_date.deductions],
    [`Year to date, ${PAY_WORDS.paid.toLowerCase()}`, p.year_to_date.net],
  ]
}

export function form138Csv(f: WireForm138): CsvRow[] {
  return [['PAN', 'Name', 'Gross salary', 'Tax deducted'], ...f.rows.map((r) => [r.pan ?? '', r.name, r.gross, r.tds]), ['', 'Total', f.total_gross, f.total_tds]]
}

export const form138Stem = (f: Pick<WireForm138, 'financial_year' | 'quarter'>): string => `form-138-fy${f.financial_year}-${f.quarter}`.toLowerCase().replace(/\s+/g, '-')

const MONEY = /^(0|[1-9][0-9]{0,11})(\.[0-9]{1,2})?$/

export const moneyProblem = (text: string, what: string): string | null => (MONEY.test(text.trim()) ? null : `${what} is an amount in rupees like 2500 or 2500.50.`)

export interface EntryInput {
  label: string
  amount: string
}

export interface SettlementInput {
  staffId: string
  lastDay: string
  fixedTerm: boolean
  recoveries: EntryInput[]
  additions: EntryInput[]
}

const filled = (e: EntryInput): boolean => e.label.trim() !== '' || e.amount.trim() !== ''

export function settlementProblem(i: SettlementInput): string | null {
  if (!i.staffId) return 'Choose who is leaving.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.lastDay)) return 'Choose the last working day.'
  for (const [what, list] of [['A recovery', i.recoveries], ['An addition', i.additions]] as const) {
    for (const e of list.filter(filled)) {
      if (!e.label.trim()) return `${what} needs a name.`
      const bad = moneyProblem(e.amount, `${what} “${e.label.trim()}”`)
      if (bad) return bad
      if (Number(e.amount) <= 0) return `${what} “${e.label.trim()}” must be more than nothing.`
    }
  }
  return null
}

const entries = (list: EntryInput[]): Entry[] => list.filter(filled).map((e) => ({ label: e.label.trim(), amount: e.amount.trim() }))

export const settlementBody = (i: SettlementInput): SettlementBody => ({
  staff_member_id: i.staffId,
  last_working_on: i.lastDay,
  recoveries: entries(i.recoveries),
  additions: entries(i.additions),
  fixed_term: i.fixedTerm,
})

const SETTLEMENT_STATUS: Record<string, [string, ChipKind]> = {
  preview: ['Preview', 'n'],
  draft: ['Draft', 'r'],
  approved: ['Approved', 'b'],
  paid: ['Paid', 'v'],
}

export const settlementStatus = (status: string): [string, ChipKind] => SETTLEMENT_STATUS[status] ?? [status, 'n']

export function gratuityNote(g: Record<string, unknown>): string {
  const reason = pick(g, 'reason')
  const years = factText(g, 'years')
  const months = factText(g, 'months')
  const head = `${years} year${years === '1' ? '' : 's'} ${months} month${months === '1' ? '' : 's'} served`
  return typeof reason === 'string' && reason ? `${head}. ${reason}` : head
}

export interface SettingsInput {
  state: string
  daysBasis: 'calendar' | 'fixed'
  fixedDays: string
  overtimeBase: 'gross' | 'basic'
  standardDayMinutes: string
  encashLeave: boolean
  encashmentDivisor: string
  basicPct: string
  hraPct: string
  gratuityPct: string
  pfOnFullBasic: boolean
  salaryCreditDay: string
}

const bpsText = (bps: number): string => String(bps / 100)

export function settingsInput(s: WireSettings, base: WireStructure | undefined): SettingsInput {
  return {
    state: s.state,
    daysBasis: s.days_basis === 'fixed' ? 'fixed' : 'calendar',
    fixedDays: String(s.fixed_days),
    overtimeBase: s.overtime_base === 'basic' ? 'basic' : 'gross',
    standardDayMinutes: String(s.standard_day_minutes),
    encashLeave: s.encash_leave,
    encashmentDivisor: String(s.encashment_divisor),
    basicPct: bpsText(base?.basic_bps ?? 5000),
    hraPct: bpsText(base?.hra_bps_of_basic ?? 4000),
    gratuityPct: bpsText(base?.gratuity_bps_of_basic ?? 481),
    pfOnFullBasic: base?.pf_on_full_basic ?? false,
    salaryCreditDay: String(base?.salary_credit_day ?? 1),
  }
}

const whole = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : null)

const bps = (text: string): number | null => {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null
  const n = Math.round(Number(text.trim()) * 100)
  return n >= 0 && n <= 10000 ? n : null
}

export function settingsProblem(i: SettingsInput): string | null {
  if (!i.state.trim()) return 'Name the state professional tax is paid in.'
  const fixed = whole(i.fixedDays)
  if (fixed === null || fixed < 20 || fixed > 31) return 'Fixed days is a whole number from 20 to 31.'
  const minutes = whole(i.standardDayMinutes)
  if (minutes === null || minutes < 240 || minutes > 720) return 'A standard day is between 240 and 720 minutes.'
  const divisor = whole(i.encashmentDivisor)
  if (divisor === null || divisor < 20 || divisor > 31) return 'The encashment divisor is a whole number from 20 to 31.'
  for (const [what, v] of [['Basic', i.basicPct], ['House rent allowance', i.hraPct], ['Gratuity', i.gratuityPct]] as const) {
    if (bps(v) === null) return `${what} is a percentage from 0 to 100, with at most two decimals.`
  }
  const day = whole(i.salaryCreditDay)
  if (day === null || day < 1 || day > 28) return 'The salary credit day is from 1 to 28.'
  return null
}

export function settingsBody(i: SettingsInput, version: number): SettingsBody {
  return {
    version,
    state: i.state.trim(),
    days_basis: i.daysBasis,
    fixed_days: Number(i.fixedDays),
    overtime_base: i.overtimeBase,
    standard_day_minutes: Number(i.standardDayMinutes),
    encash_leave: i.encashLeave,
    encashment_divisor: Number(i.encashmentDivisor),
  }
}

const structureProposal = (i: SettingsInput) => ({
  basic_bps: bps(i.basicPct) ?? 0,
  hra_bps_of_basic: bps(i.hraPct) ?? 0,
  gratuity_bps_of_basic: bps(i.gratuityPct) ?? 0,
  pf_on_full_basic: i.pfOnFullBasic,
})

export const structureBody = (i: SettingsInput, effectiveOn: string) => ({ ...structureProposal(i), effective_on: effectiveOn, salary_credit_day: Number(i.salaryCreditDay) })

export const previewBody = (i: SettingsInput, version: number, month?: string): PreviewBody => ({
  ...(month ? { month } : {}),
  settings: settingsBody(i, version),
  structure: structureProposal(i),
})

export const defaultStructure = (list: readonly WireStructure[], today: string): WireStructure | undefined =>
  list.filter((s) => s.staff_member_id === null && s.effective_on <= today).sort((a, b) => b.effective_on.localeCompare(a.effective_on))[0]

export function changeText(v: string): string {
  const n = num(v)
  if (n === 0) return 'no change'
  return `${n > 0 ? '+' : '−'}${inr2(Math.abs(n))}`
}
