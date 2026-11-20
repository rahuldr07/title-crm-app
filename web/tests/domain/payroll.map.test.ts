import { describe, expect, it } from 'vitest'
import {
  changeText,
  dayFacts,
  form138Csv,
  monthName,
  monthsBack,
  moneyProblem,
  newestFirst,
  payslipCsv,
  settingsBody,
  settingsInput,
  settingsProblem,
  settlementBody,
  settlementProblem,
  signedRupees,
  warningsText,
  whyFigures,
} from '@/domain/payroll/payroll.map'
import { NO_PAYROLL_CAPS, payrollRefusal } from '@/domain/payroll/payrollBook'
import type { WirePayslip, WireRun, WireSettings } from '@/domain/payroll/payroll.api'

const slip: WirePayslip = {
  payslip_id: 'p1',
  run_id: 'r1',
  staff_member_id: 's1',
  name: 'Asha Rao',
  employee_code: 'E-1',
  departments: ['Search'],
  month: '2026-09',
  live: false,
  status: 'published',
  days: { calendar: 30, basis: 30, present: 22, paid_leave: '1.0', unpaid_leave: '0', absent: '1', lop: '1.0', paid: '29.0' },
  earnings: [{ code: 'basic', label: 'Basic', amount: '20000.00' }],
  deductions: [{ code: 'pf', label: 'Provident fund (employee)', amount: '1800.00' }],
  reimbursements: [],
  employer: [{ code: 'gratuity', label: 'Gratuity provision', amount: '962.00' }],
  gross: '20000.00',
  total_deductions: '1800.00',
  reimbursed: '0.00',
  net: '18200.00',
  net_in_words: 'Eighteen thousand two hundred only',
  structure: { basic_bps: 5000, lifted_to_wage_floor: false },
  statutory: {
    pf: { employee: '1800.00', epf_wage: '15000.00', employer_total: '1800.00', eps: '1250.00' },
    esi: { covered: false },
    pt: { amount: '200.00', state: 'Karnataka' },
    tds: { monthly: '0.00', regime: 'new', section: '392', annual_tax: '0.00', taxable_income: '0.00', already_deducted: '0.00', months_left: 7 },
  },
  year_to_date: { gross: '20000.00', deductions: '1800.00', net: '18200.00', tds: '0.00', months: 1 },
  has_document: true,
  warnings: [],
  occurred_at: null,
}

describe('payroll map', () => {
  it('names a month key and walks back from today', () => {
    expect(monthName('2026-09')).toBe('Sep 2026')
    expect(monthsBack('2026-02', 4)).toEqual(['2026-02', '2026-01', '2025-12', '2025-11'])
  })

  it('shows exact money without float drift', () => {
    expect(signedRupees('-1500.50')).toContain('1,500.50')
    expect(signedRupees('-1500.50').startsWith('−')).toBe(true)
    expect(changeText('0.00')).toBe('no change')
    expect(changeText('250.00')).toMatch(/^\+/)
  })

  it('orders runs newest first', () => {
    const runs = [{ month: '2026-07' }, { month: '2026-09' }, { month: '2026-08' }] as WireRun[]
    expect(newestFirst(runs).map((r) => r.month)).toEqual(['2026-09', '2026-08', '2026-07'])
  })

  it('reads the days a payslip was counted on', () => {
    const facts = Object.fromEntries(dayFacts(slip))
    expect(facts['Unpaid days']).toBe('1')
    expect(facts['Days paid']).toBe('29')
  })

  it('explains the figures from the statutory record', () => {
    const heads = whyFigures(slip).map((w) => w.head)
    expect(heads.some((h) => h.includes('Basic is 50%'))).toBe(true)
    expect(heads).toContain('ESI does not apply')
    expect(heads.some((h) => h.includes('Karnataka'))).toBe(true)
  })

  it('builds the payslip and return files from the wire figures', () => {
    const rows = payslipCsv(slip, 'Harbor')
    expect(rows[0]).toEqual(['Payslip', 'Harbor', 'Sep 2026'])
    expect(rows).toContainEqual(['Paid to account', '18200.00'])
    const form = form138Csv({ form: 'Form 138', certificate: '', section: '392', quarter: 'Q2', financial_year: 2026, rows: [{ name: 'A', pan: null, months: [], gross: '1.00', tds: '0.00' }], total_gross: '1.00', total_tds: '0.00', missing_pan: ['A'], runs_included: [] })
    expect(form[1]).toEqual(['', 'A', '1.00', '0.00'])
  })

  it('accepts only exact rupee amounts', () => {
    expect(moneyProblem('2500.50', 'It')).toBeNull()
    expect(moneyProblem('2500.555', 'It')).not.toBeNull()
    expect(moneyProblem('-5', 'It')).not.toBeNull()
    expect(moneyProblem('', 'It')).not.toBeNull()
  })

  it('checks a settlement before it is sent and drops blank rows', () => {
    const base = { staffId: 's1', lastDay: '2026-09-30', fixedTerm: false, recoveries: [{ label: '', amount: '' }], additions: [] }
    expect(settlementProblem(base)).toBeNull()
    expect(settlementBody(base).recoveries).toEqual([])
    expect(settlementProblem({ ...base, staffId: '' })).toMatch(/who is leaving/i)
    expect(settlementProblem({ ...base, additions: [{ label: 'Bonus', amount: '0' }] })).toMatch(/more than nothing/)
    expect(settlementProblem({ ...base, recoveries: [{ label: '', amount: '5' }] })).toMatch(/needs a name/)
  })

  it('round trips settings and rejects out of range values', () => {
    const wire: WireSettings = { version: 3, state: 'Karnataka', days_basis: 'calendar', fixed_days: 30, overtime_base: 'gross', standard_day_minutes: 480, encash_leave: true, encashment_divisor: 30 }
    const input = settingsInput(wire, undefined)
    expect(settingsProblem(input)).toBeNull()
    expect(settingsBody(input, 3)).toEqual(wire)
    expect(settingsProblem({ ...input, basicPct: '120' })).toMatch(/percentage/)
    expect(settingsProblem({ ...input, fixedDays: '19' })).toMatch(/20 to 31/)
    expect(settingsProblem({ ...input, salaryCreditDay: '29' })).toMatch(/1 to 28/)
  })
})

describe('payroll refusals', () => {
  it('names the missing capability', () => {
    const caps = { ...NO_PAYROLL_CAPS, view: true }
    expect(payrollRefusal({ caps, unread: [] }, 'Approving', 'approve')).toContain('approve payroll')
    expect(payrollRefusal({ caps: { ...caps, approve: true }, unread: [] }, 'Approving', 'approve')).toBeNull()
    expect(payrollRefusal({ caps: { ...caps, manage: true }, unread: ['runs'] }, 'Editing', 'manage', 'runs')).toMatch(/could not be read/)
  })
})

describe('payslip warnings', () => {
  it('say what the server meant and never print a code', () => {
    expect(warningsText(['missing_punches', 'negative_net'])).toBe(
      'Some days have an unpaired punch and were counted as worked. Deductions are more than the pay, so net pay is below zero.',
    )
    expect(warningsText(['something_new'])).not.toContain('something_new')
  })
})
