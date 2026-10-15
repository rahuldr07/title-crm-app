import { PAYCFG, PAYMONTHS, ATT, ARREARS, CLAIMS } from '@/data/hrms'
import { STAFF } from '@/data/people'
import { structureOf, taxUnder } from '@/domain/payroll/structure'
import { otMinsFor, otPay, payslipOf } from '@/domain/payroll/payroll'
import { words } from '@/domain/payroll/amountInWords'
import { fyOfMonth } from '@/domain/payroll/fiscalYear'
import { MONTHS } from '@/shared/lib/format'
import { DEFECTS, diverge, emit, joinWhy, rupees, type Case } from './lib'
import * as ref from './reference'

const MONTH_NUMBER: Record<string, number> = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 }
const MONTHS_LEFT: Record<string, number> = { Apr: 12, May: 11, Jun: 10, Jul: 9, Aug: 8, Sep: 7, Oct: 6, Nov: 5, Dec: 4, Jan: 3, Feb: 2, Mar: 1 }
const CTCS = [0, 96000, 180000, 240000, 252000, 274000, 300000, 336000, 340000, 441000, 509000, 600000, 725000, 840000, 1200000, 1363000, 2400000, 3600000]
const GROSSES = [0, 5000, 9999, 10000, 14999, 15000, 15001, 19999, 20000, 20001, 21000, 21001, 22000, 24999, 25000, 25001, 30000, 45000, 100000]
const BASICS = [0, 5000, 9999, 14999, 15000, 15001, 20000, 25000, 40000, 100000]

export function exportPayroll(): void {
  const cfg = PAYCFG
  const spec = {
    basic_pct: cfg.basicPct,
    hra_pct_of_basic: cfg.hraPctOfBasic,
    pf_pct: cfg.pfPct,
    pf_wage_ceiling: cfg.pfWageCeiling,
    pf_on_full_basic: cfg.pfOnFullBasic,
    gratuity_pct: cfg.gratuityPct,
  }

  const structure: Case[] = []
  for (const ctc of CTCS) {
    const s = structureOf({ ctc }, cfg)
    const exact = ref.structure(ctc)
    structure.push(
      diverge(
        {
          id: String(ctc),
          input: { ctc: String(ctc), ...spec },
          output: {
            monthly: rupees(s.monthly),
            basic: rupees(s.basic),
            hra: rupees(s.hra),
            special: rupees(s.special),
            gross: rupees(s.gross),
            employer_pf: rupees(s.epfEr),
            gratuity: rupees(s.grat),
          },
        },
        {
          monthly: String(exact.monthly),
          basic: String(exact.basic),
          hra: String(exact.hra),
          special: String(exact.special),
          gross: String(exact.gross),
          employer_pf: String(exact.employerPf),
          gratuity: String(exact.gratuity),
        },
        DEFECTS.rounding,
      ),
    )
  }
  emit('payroll/structure', { cases: structure })

  const pf: Case[] = []
  for (const basic of BASICS)
    for (const full of [false, true]) {
      const wage = full ? basic : Math.min(basic, cfg.pfWageCeiling)
      pf.push({
        id: `${basic}/${full ? 'full' : 'capped'}`,
        input: { basic: String(basic), pf_on_full_basic: full, ceiling: String(cfg.pfWageCeiling), employee_pct: cfg.pfPct },
        output: { employee: rupees((wage * cfg.pfPct) / 100) },
      })
    }
  emit('payroll/provident_fund', { cases: pf })

  const esi: Case[] = []
  for (const gross of GROSSES) {
    const limit = cfg.esiGrossLimit
    const employee = gross <= limit ? Math.round((gross * cfg.esiPct) / 100) : 0
    const employer = employee ? Math.round((gross * 3.25) / 100) : 0
    const exact = ref.esi(gross, gross <= limit)
    esi.push(
      diverge(
        {
          id: String(gross),
          input: { gross: String(gross), limit: String(limit), employee_pct: cfg.esiPct, employer_pct: 3.25 },
          output: { employee: rupees(employee), employer: rupees(employer) },
        },
        { employee: String(exact.employee), employer: String(exact.employer) },
        DEFECTS.esiRounding,
      ),
    )
  }
  emit('payroll/esi', { cases: esi })

  const pt: Case[] = []
  for (const gross of GROSSES)
    pt.push(
      diverge(
        {
          id: String(gross),
          input: { gross: String(gross), state: cfg.ptState, flat: String(cfg.ptAmount) },
          output: rupees(gross > 0 ? cfg.ptAmount : 0),
        },
        String(ref.professionalTax(gross, 6)),
        DEFECTS.professionalTax,
      ),
    )
  emit('payroll/professional_tax', { cases: pt })

  const tds: Case[] = []
  for (const regime of ['new', 'old'] as const)
    for (const annual of [0, 300000, 500000, 700000, 775000, 800000, 1000000, 1275000, 1300000, 1500000, 2000000, 3000000, 5000000])
      for (const declared of regime === 'old' ? [0, 150000] : [0])
        {
          const exact = ref.tax(regime, annual, declared)
          tds.push(
            diverge(
              {
                id: `${regime}/${annual}/${declared}`,
                input: { regime, annual_gross: String(annual), declared: String(declared) },
                output: { annual: rupees(taxUnder(regime, annual, declared)), monthly: rupees(taxUnder(regime, annual, declared) / 12) },
              },
              { annual: String(exact), monthly: String(Math.max(0, Math.round(exact / 12))) },
              DEFECTS.marginalRelief,
            ),
          )
        }
  emit('payroll/tds', { cases: tds })

  const slips: Case[] = []
  for (const mn of PAYMONTHS)
    for (const p of STAFF.filter((x) => x.active !== false && x.ctc)) {
      const a = ATT[mn]?.[p.id]
      if (!a) continue
      const s = payslipOf(p, mn)
      const minutes = otMinsFor(p.id, mn)
      const arrears = ARREARS.filter((x) => x.who === p.id && x.mn === mn).reduce((t, x) => t + x.amt, 0)
      const claims = CLAIMS.filter((c) => c.who === p.id && c.mn === mn && c.st !== 'rejected' && c.st !== 'pending').reduce((t, c) => t + c.amt, 0)
      const loans = s.loanDeds.reduce((t, d) => t + d.amount, 0)
      const exact = ref.slip({
        ctc: p.ctc ?? 0,
        working: a.working,
        lop: a.lop,
        minutes,
        arrears,
        claims,
        loans,
        monthsLeft: MONTHS_LEFT[mn.slice(0, 3)] ?? 12,
        calendarMonth: MONTH_NUMBER[mn.slice(0, 3)] ?? 1,
        regime: cfg.regime,
      })
      const original = {
        id: `${mn}/${p.id}`,
        input: {
          person: p.id,
          month: mn,
          ctc: String(p.ctc),
          working: a.working,
          lop: a.lop,
          payable: a.payable,
          overtime_minutes: minutes,
          arrears: String(arrears),
          claims: String(claims),
          loans: String(loans),
          regime: cfg.regime,
        },
        output: {
          basic: rupees(s.earn[0]?.[1] ?? 0),
          hra: rupees(s.earn[1]?.[1] ?? 0),
          special: rupees(s.earn[2]?.[1] ?? 0),
          overtime: rupees(otPay(p, mn)),
          gross: rupees(s.gross),
          pf: rupees(s.epf),
          esi: rupees(s.esi),
          professional_tax: rupees(s.pt),
          tds: rupees(s.tds),
          total_deductions: rupees(s.totalDed),
          net: rupees(s.net),
        },
      }
      const reasons: string[] = []
      const flatTds = Math.round(ref.tax(cfg.regime, (structureOf(p, cfg).gross) * 12, 0, { relief: false, ten: false }) / 12)
      const out = original.output as Record<string, string>
      for (const key of Object.keys(out)) {
        if (out[key] === exact[key]) continue
        if (['basic', 'hra', 'special', 'gross'].includes(key)) reasons.push(DEFECTS.rounding)
        else if (key === 'professional_tax') reasons.push(DEFECTS.professionalTax)
        else if (key === 'esi') reasons.push(DEFECTS.esiCoverage)
        else if (key === 'tds') reasons.push(flatTds === Number(out[key]) ? DEFECTS.marginalRelief : DEFECTS.tdsTrueUp)
        else if (key === 'overtime') reasons.push(DEFECTS.overtimeFloor)
        else reasons.push('Derived from a figure above that differs.')
      }
      const own = reasons.filter((r) => r !== 'Derived from a figure above that differs.')
      slips.push(diverge(original, exact, joinWhy(...(own.length ? own : reasons))))
    }
  emit('payroll/payslip', { cases: slips })

  const inWords: Case[] = []
  const values = [0, 1, 7, 19, 20, 21, 99, 100, 101, 999, 1000, 1001, 12345, 99999, 100000, 123456, 1000000, 9999999, 10000000, 123456789, -1, -250, -1234567, 0.4, 0.5, 1.5, 2.5, -0.5, -1.5, -2.5, 999.5, 1234.567]
  for (const v of values) {
    const half = Math.abs(v % 1) === 0.5 && v < 0
    const exact = words(Math.sign(v) * Math.round(Math.abs(v)))
    const c: Case = { id: String(v), input: { amount: String(v) }, output: words(v) }
    inWords.push(half ? diverge(c, exact === 'Zero' ? 'Zero' : exact, DEFECTS.negativeHalf) : c)
  }
  emit('payroll/amount_in_words', { cases: inWords })

  const fy: Case[] = []
  for (const year of [2024, 2025, 2026, 2027])
    for (let m = 0; m < 12; m++) {
      const mn = `${MONTHS[m]} ${year}`
      fy.push({
        id: mn,
        input: { year, month: m + 1 },
        output: { start_year: fyOfMonth(mn) },
      })
    }
  emit('payroll/fiscal_year', { cases: fy })
}
