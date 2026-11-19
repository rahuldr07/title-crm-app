import type { Person } from '@/data/types'
import { bankProblem, idProblem } from '@/shared/lib/forms'
import { daysSince, parseUsDate } from '@/shared/lib/format'

export interface OnboardingStep {
  k: 'login' | 'dep' | 'doj' | 'ctc' | 'bank' | 'pan' | 'uan' | 'aadhaar' | 'emg'
  label: string
  why: string
  done: boolean
}

const NEW_FOR_DAYS = 90

const isNew = (p: Person): boolean => {
  if (!p.doj) return true
  const d = parseUsDate(p.doj)
  return Number.isNaN(d.getTime()) || daysSince(d) <= NEW_FOR_DAYS
}

const filled = (kind: 'pan' | 'uan' | 'aadhaar', v: string) => !!v.trim() && !idProblem(kind, v)

export function onboarding(p: Person): OnboardingStep[] | null {
  return p.active === false || !isNew(p) ? null : recordSteps(p)
}

export function recordSteps(p: Person): OnboardingStep[] {
  return [
    { k: 'login', label: 'Work email', why: 'They sign in with it and see their own work, leave and payslips.', done: !!p.e?.trim() },
    { k: 'dep', label: 'Department', why: 'Assignment gives work only to someone in a department.', done: p.dep.length > 0 },
    { k: 'doj', label: 'Date of joining', why: 'The first month’s pay, leave accrual and gratuity count from it.', done: !!p.doj },
    { k: 'ctc', label: 'Cost to company', why: 'Payroll has nothing to pay without it.', done: (p.ctc ?? 0) > 0 },
    { k: 'bank', label: 'Bank account and IFSC', why: 'The salary is left out of the bank file until it is real.', done: !!p.bank?.acct && !bankProblem(p.bank) },
    { k: 'pan', label: 'PAN', why: 'Without it TDS comes off at the higher rate.', done: filled('pan', p.pan) },
    { k: 'uan', label: 'UAN', why: 'The provident fund return names them by it.', done: filled('uan', p.uan) },
    { k: 'aadhaar', label: 'Aadhaar', why: 'PF and ESIC filings ask for it.', done: filled('aadhaar', p.aadhaar) },
    { k: 'emg', label: 'Emergency contact', why: 'Who is called if something happens at work.', done: !!p.emg?.n.trim() && !!p.emg.mob.trim() },
  ]
}
