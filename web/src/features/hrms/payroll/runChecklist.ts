import type { Claim, LoanRecord, Person, RunState } from '@/data/types'
import type { StepState } from '@/shared/ui/Steps'
import type { Payslip } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { openLoansFor, outstanding } from '@/domain/loans/loans'
import { bankProblem } from '@/shared/lib/forms'
import { MONTHS } from '@/shared/lib/format'

export type PayStep = 'attendance' | 'figures' | 'review' | 'approve' | 'publish' | 'bank'
export type PayStage = 'open' | 'figured' | 'approved' | 'published'

const ORDER: readonly PayStep[] = ['attendance', 'figures', 'review', 'approve', 'publish', 'bank']

const SEED_STAGE: Record<RunState, PayStage> = { draft: 'open', locked: 'figured', approved: 'approved', paid: 'published' }

export const stageOfSeed = (state: RunState): PayStage => SEED_STAGE[state]

export const stageOfServer = (status: string | undefined): PayStage =>
  status === undefined ? 'open' : status === 'published' ? 'published' : status === 'approved' ? 'approved' : 'figured'

export const nowStep = (stage: PayStage, reviewed: boolean): PayStep | null =>
  stage === 'open' ? 'attendance' : stage === 'figured' ? (reviewed ? 'approve' : 'review') : stage === 'approved' ? 'publish' : null

export function payrollSteps(stage: PayStage, reviewed: boolean): { id: PayStep; state: StepState; keep: boolean }[] {
  const now = nowStep(stage, reviewed)
  const at = now ? ORDER.indexOf(now) : ORDER.length
  return ORDER.map((id, i) => ({
    id,
    state: i < at ? 'done' : i === at ? 'now' : 'todo',
    keep: id === 'bank' || (id === 'review' && stage === 'figured'),
  }))
}

export interface CopyFacts {
  month: string
  people: number
  server: boolean
  unpaid?: number
  figuredOn?: string
  by?: string | null
  bank?: string
}

export interface StepCopy {
  title: string
  doneTitle: string
  text: string
  done: string
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function stepCopy(f: CopyFacts, reference = true): Record<PayStep, StepCopy> {
  const people = plural(f.people, 'person', 'people')
  return {
    attendance: f.server
      ? { title: 'Start the run', doneTitle: 'Run started', text: `${f.month} has no pay run yet. Starting one works out every figure from salaries, attendance and leave.`, done: 'Started. The figures follow attendance and leave until the run is approved.' }
      : { title: 'Lock attendance', doneTitle: 'Attendance locked', text: `Days present, paid leave and unpaid days for ${f.month} are frozen, so the figures stop moving.`, done: `Locked. ${plural(f.unpaid ?? 0, 'unpaid day')} in all.` },
    figures: {
      title: reference ? 'Calculate salaries' : 'Work out pay',
      doneTitle: 'Pay worked out',
      text: 'Salary × attendance, with provident fund, ESI, professional tax and income tax taken off.',
      done: `Figured for ${people}${f.figuredOn ? ` on ${f.figuredOn}` : ''}.`,
    },
    review: { title: reference ? 'Review payroll' : 'Review the run', doneTitle: 'Reviewed', text: 'Check these before anyone is paid. Each line says what is unusual this month.', done: 'Reviewed.' },
    approve: { title: 'Approve payroll', doneTitle: 'Approved', text: 'Your sign-off. After this the month is closed to edits and nobody’s figure can change.', done: f.by ? `Approved by ${f.by}.` : 'Approved.' },
    publish: {
      title: 'Publish payslips',
      doneTitle: 'Payslips published',
      text: `All ${people} see their ${f.month} payslip in My pay. Until now they see nothing: a draft is never shown to staff.`,
      done: `Published. ${people} can open their payslip.`,
    },
    bank: {
      title: 'Download the bank file',
      doneTitle: 'Bank file ready',
      text: `One file${f.bank ? ` for ${f.bank}` : ''} with name, account, IFSC and amount for everyone with a bank account on record.`,
      done: `Get the file and upload it to ${f.bank ? `${f.bank} net banking` : 'your bank'}. The statutory files are beside it.`,
    },
  }
}

export const primaryLabel = (step: PayStep | null, server: boolean): string | null =>
  step === 'attendance' ? (server ? 'Start the run' : 'Lock attendance') : step === 'review' ? 'Finish the review' : step === 'approve' ? 'Approve payroll' : step === 'publish' ? 'Publish payslips' : null

export const CLOSED_TO_EDITS = 'An approved month cannot be reopened. Correct it with an adjustment next month.'

export const stepNumber = (step: PayStep): number => ORDER.indexOf(step) + 1

export const STEP_COUNT = ORDER.length

function payDayDate(month: string, day: number): Date | null {
  const [m, y] = month.split(' ')
  const i = MONTHS.indexOf(m ?? '')
  if (i < 0 || !Number(y)) return null
  return new Date(Number(y) + (i === 11 ? 1 : 0), (i + 1) % 12, day)
}

const daysTo = (due: Date, today: Date): number => Math.round((due.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86400000)

export function dueLine(month: string, day: number, today: Date): { text: string; tone: 'bad' | 'warn' | null } | null {
  const due = payDayDate(month, day)
  if (!due) return null
  const days = daysTo(due, today)
  const when = payDayOf(month, day)
  if (days < 0) return { text: `was due ${when} · ${plural(-days, 'day')} late`, tone: 'bad' }
  return { text: `by ${when} · ${days === 0 ? 'today' : `in ${plural(days, 'day')}`}`, tone: days <= 3 ? 'warn' : null }
}

export function payDayLine(month: string, day: number, today: Date): { text: string; tone: 'bad' | 'warn' | null } | null {
  const due = payDayDate(month, day)
  if (!due) return null
  const days = daysTo(due, today)
  const when = payDayOf(month, day)
  if (days < 0) return { text: `Pay day was ${when}, ${plural(-days, 'day')} ago`, tone: 'bad' }
  if (days === 0) return { text: `Pay day is today, ${when}`, tone: 'warn' }
  return { text: `Pay day is ${when}, in ${plural(days, 'day')}`, tone: days <= 3 ? 'warn' : null }
}

function payDayOf(month: string, day: number): string {
  const [m, y] = month.split(' ')
  const i = MONTHS.indexOf(m ?? '')
  if (i < 0) return `${day}`
  return `${day} ${MONTHS[(i + 1) % 12]}${i === 11 ? ` ${Number(y) + 1}` : ''}`
}

export type FixKind = 'bank' | 'doj' | 'ctc' | 'payslip' | 'leaving' | 'approvals' | 'register'

export interface Check {
  key: string
  title: string
  detail: string
  bad: boolean
  fix?: { label: string; kind: FixKind; id?: string }
  list?: Check[]
}

const grouped = (key: string, rows: Check[], title: string, detail: string): Check[] => {
  const [first] = rows
  return first && rows.length > 3 ? [{ key, title: `${rows.length} people · ${title}`, detail, bad: first.bad, list: rows }] : rows
}

export interface CheckFacts {
  month: string
  list: Payslip[]
  noCtc: Person[]
  loans: LoanRecord[]
  claims: Claim[]
}

export function seedChecks({ month, list, noCtc, loans, claims }: CheckFacts): Check[] {
  const people = list.map((x) => x.p)
  const out: Check[] = []
  const byProblem = new Map<string, Person[]>()
  for (const p of people) {
    const problem = bankProblem(p.bank)
    if (problem) byProblem.set(problem, [...(byProblem.get(problem) ?? []), p])
  }
  for (const [problem, them] of byProblem) {
    const rows = them.map((p): Check => ({ key: `bank-${p.id}`, title: `${p.n} · ${problem.toLowerCase()}`, detail: `Pay would bounce, so ${p.n.split(' ')[0]} is left out of the bank file until it is added.`, bad: true, fix: { label: 'Add the account', kind: 'bank', id: p.id } }))
    out.push(...grouped(`bank-${problem}`, rows, problem.toLowerCase(), 'Pay would bounce, so they are left out of the bank file until their accounts are added.'))
  }
  const ctc = noCtc.map((p): Check => ({ key: `ctc-${p.id}`, title: `${p.n} · no salary on record`, detail: 'Nothing to pay, so left out of the run.', bad: true, fix: { label: 'Set the salary', kind: 'ctc', id: p.id } }))
  out.push(...grouped('ctc', ctc, 'no salary on record', 'Nothing to pay, so they are left out of the run.'))
  const doj = people.filter((x) => !x.doj).map((p): Check => ({ key: `doj-${p.id}`, title: `${p.n} · no joining date`, detail: 'Paid a full month, and gratuity cannot be worked out.', bad: false, fix: { label: 'Set the date', kind: 'doj', id: p.id } }))
  out.push(...grouped('doj', doj, 'no joining date', 'Paid a full month, and gratuity cannot be worked out.'))
  for (const x of list.filter((s) => s.unpaid > 0)) {
    out.push({ key: `lop-${x.p.id}`, title: `${x.p.n} · ${plural(x.unpaid, 'unpaid day')}`, detail: `${inr(x.lopAmt)} less than the monthly salary of ${inr(x.st.gross)}.`, bad: false, fix: { label: 'See the payslip', kind: 'payslip', id: x.p.id } })
  }
  for (const p of people.filter((x) => x.leaving)) {
    const owed = openLoansFor(p.id, loans).reduce((a, l) => a + outstanding(l), 0)
    if (owed) out.push({ key: `loan-${p.id}`, title: `${p.n} · leaving with a loan balance`, detail: `${inr(owed)} is still owed. It comes off the final settlement.`, bad: false, fix: { label: 'See the settlement', kind: 'leaving' } })
  }
  const waiting = claims.filter((c) => c.mn === month && c.st === 'pending')
  if (waiting.length) out.push({ key: 'claims-waiting', title: `${plural(waiting.length, 'claim')} waiting for a decision`, detail: `Decide ${waiting.length === 1 ? 'it' : 'them'} before the run is approved, or ${waiting.length === 1 ? 'it waits' : 'they wait'} a month.`, bad: false, fix: { label: 'Open Approvals', kind: 'approvals' } })
  const paid = list.filter((x) => x.claims > 0)
  if (paid.length) {
    const sum = paid.reduce((a, x) => a + x.claims, 0)
    out.push({ key: 'claims-paid', title: `Claims approved in ${month}`, detail: `${inr(sum)} is paid on top of salary, untaxed: ${paid.map((x) => `${x.p.n} ${inr(x.claims)}`).join(', ')}.`, bad: false, fix: { label: 'See the register', kind: 'register' } })
  }
  return out
}
