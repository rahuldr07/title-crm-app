import { describe, expect, it } from 'vitest'
import { PAYCFG } from '@/data/hrms'
import { bandLines, readBands } from '@/domain/payroll/ptBands'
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
    const cfg = { ...PAYCFG, ptStates: { ...PAYCFG.ptStates, Telangana: { slabs: [[15001, 0], [20001, 150]] as [number, number][], top: 200 } } }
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

describe('a state’s professional tax bands, as typed', () => {
  it('reads bands from the lowest salary up', () => {
    expect(readBands([{ below: '15,001', amount: '0' }, { below: '20001', amount: '150' }], '200')).toEqual({ bands: { slabs: [[15001, 0], [20001, 150]], top: 200 } })
  })

  it('takes a flat amount when there are no bands', () => {
    expect(readBands([], '200')).toEqual({ bands: { slabs: [], top: 200 } })
  })

  it('refuses a band that does not stop higher than the one before, a blank and a missing top amount', () => {
    expect(readBands([{ below: '20000', amount: '0' }, { below: '15000', amount: '150' }], '200')).toEqual({ problem: 'Band 2 must stop at a higher salary than the band before it.' })
    expect(readBands([{ below: '', amount: '0' }], '200')).toEqual({ problem: 'Band 1 needs the salary it stops under.' })
    expect(readBands([{ below: '10000', amount: '' }], '200')).toEqual({ problem: 'Band 1 needs an amount. Enter 0 for none.' })
    expect(readBands([], '')).toEqual({ problem: 'Enter what is taken from the highest salaries. Enter 0 for none.' })
  })

  it('words the bands one line each', () => {
    const money = (n: number) => `Rs ${n}`
    expect(bandLines({ slabs: [[10000, 0], [20000, 150]], top: 200 }, money)).toEqual(['Nothing under Rs 10000', 'Rs 150 under Rs 20000', 'Rs 200 from Rs 20000'])
    expect(bandLines({ slabs: [], top: 200 }, money)).toEqual(['Rs 200 at every salary'])
  })
})
