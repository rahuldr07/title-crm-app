import { describe, expect, it } from 'vitest'
import { PAYCFG } from '@/data/hrms'
import { esiOf, ptBandsOf, ptOf, ptStateOf, salaryPreview, structureOf } from '@/domain/payroll/structure'

describe('a monthly salary is all payroll needs', () => {
  it('splits 15,282 as the April 2026 sample payslip does', () => {
    const p = salaryPreview(15282, PAYCFG)
    expect([p.st.basic, p.st.hra, p.st.vda, p.st.other]).toEqual([7641, 3056, 2598, 1987])
    expect(p.st.gross).toBe(15282)
    expect([p.pf, p.esi, p.pt]).toEqual([1229, 115, 150])
    expect(p.deductions).toBe(1494)
    expect(p.net).toBe(13788)
  })

  it('always adds back up to the salary entered', () => {
    for (const salary of [1, 9999, 10000, 12345, 19999, 20000, 21000, 21001, 22000, 48731, 250000]) {
      const st = structureOf({ salary }, PAYCFG)
      expect(st.basic + st.hra + st.vda + st.other).toBe(salary)
    }
  })

  it('takes professional tax by band: none under 10,000, 150 under 20,000, 200 from there', () => {
    expect([0, 9999, 10000, 19999, 20000, 22001].map((g) => ptOf(g, PAYCFG))).toEqual([0, 0, 150, 150, 200, 200])
  })

  it('takes ESI at 0.75% up to a gross of 21,000 and not above it', () => {
    expect(esiOf(20000, PAYCFG)).toBe(150)
    expect(esiOf(21000, PAYCFG)).toBe(158)
    expect(esiOf(21001, PAYCFG)).toBe(0)
  })

  it('takes PF at 12% of basic and VDA, up to the wage ceiling', () => {
    expect(salaryPreview(15282, PAYCFG).pf).toBe(1229)
    expect(salaryPreview(40000, PAYCFG).pf).toBe(1800)
    expect(salaryPreview(40000, { ...PAYCFG, pfOnFullBasic: true }).pf).toBe(3216)
  })

  it('works the yearly cost out from the salary, the company PF and gratuity', () => {
    const st = structureOf({ salary: 15282 }, PAYCFG)
    expect(st.ctc).toBe((15282 + st.epfEr + st.grat) * 12)
  })

  it('takes professional tax by the state a person works in, and the company state when none is set', () => {
    const cfg = { ...PAYCFG, ptStates: { Telangana: { slabs: [[15001, 0], [20001, 150]] as [number, number][], top: 200 } } }
    expect(ptStateOf({ workState: 'Telangana' }, cfg)).toBe('Telangana')
    expect(ptStateOf({}, cfg)).toBe('Andhra Pradesh')
    expect(ptOf(12000, cfg, 'Telangana')).toBe(0)
    expect(ptOf(12000, cfg)).toBe(150)
    expect(salaryPreview(18000, cfg, 'Telangana').pt).toBe(150)
  })

  it('takes none in a state with no bands set, and says the state has none', () => {
    expect(ptBandsOf('Kerala', PAYCFG)).toBeNull()
    expect(ptOf(50000, PAYCFG, 'Kerala')).toBe(0)
  })
})
