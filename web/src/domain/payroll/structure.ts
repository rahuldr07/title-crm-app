import { OLDSLABS, OLDSTD, STDDED, TAXSLABS } from '@/data/hrms'
import { currentPayCfg } from '@/domain/company/company'
import type { PayConfig, Person } from '@/data/types'

export interface Structure {
  ctc: number
  monthly: number
  basic: number
  hra: number
  vda: number
  other: number
  gross: number
  epfEr: number
  grat: number
  pfWage: number
}

export const pfWageOf = (basic: number, vda: number, cfg: PayConfig): number => (cfg.pfOnFullBasic ? basic + vda : Math.min(basic + vda, cfg.pfWageCeiling))

export const ptStateOf = (p: Pick<Person, 'workState'> | undefined, cfg: PayConfig): string => p?.workState || cfg.ptState

export const ptBandsOf = (state: string, cfg: PayConfig): { slabs: [number, number][]; top: number } | null =>
  state === cfg.ptState ? { slabs: cfg.ptSlabs, top: cfg.ptAmount } : (cfg.ptStates[state] ?? null)

export function ptOf(gross: number, cfg: PayConfig, state: string = cfg.ptState): number {
  const bands = ptBandsOf(state, cfg)
  if (!bands || gross <= 0) return 0
  return bands.slabs.find(([below]) => gross < below)?.[1] ?? bands.top
}

export const esiOf = (gross: number, cfg: PayConfig): number => (gross > 0 && gross <= cfg.esiGrossLimit ? Math.round((gross * cfg.esiPct) / 100) : 0)

function grossFromCtc(ctc: number, cfg: PayConfig): number {
  const m = ctc / 12
  const basic = Math.round((m * cfg.basicPct) / 100)
  const wage = cfg.pfOnFullBasic ? basic : Math.min(basic, cfg.pfWageCeiling)
  return Math.max(0, Math.round(m - Math.round((wage * cfg.pfPct) / 100) - Math.round((basic * cfg.gratuityPct) / 100)))
}

export function structureOf(p: Pick<Person, 'ctc' | 'salary'>, cfg: PayConfig = currentPayCfg()): Structure {
  const gross = Math.max(0, Math.round(p.salary ?? grossFromCtc(p.ctc ?? 0, cfg)))
  const basic = Math.round((gross * cfg.basicPct) / 100)
  const hra = Math.round((basic * cfg.hraPctOfBasic) / 100)
  const vda = Math.min(Math.round((gross * cfg.vdaPct) / 100), Math.max(0, gross - basic - hra))
  const other = Math.max(0, gross - basic - hra - vda)
  const pfWage = pfWageOf(basic, vda, cfg)
  const epfEr = Math.round((pfWage * cfg.pfPct) / 100)
  const grat = Math.round((basic * cfg.gratuityPct) / 100)
  const monthly = gross + epfEr + grat
  return { ctc: monthly * 12, monthly, basic, hra, vda, other, gross, epfEr, grat, pfWage }
}

export interface SalaryPreview {
  st: Structure
  pf: number
  esi: number
  pt: number
  deductions: number
  net: number
}

export function salaryPreview(salary: number, cfg: PayConfig = currentPayCfg(), state: string = cfg.ptState): SalaryPreview {
  const st = structureOf({ salary }, cfg)
  const pf = st.epfEr
  const esi = esiOf(st.gross, cfg)
  const pt = ptOf(st.gross, cfg, state)
  return { st, pf, esi, pt, deductions: pf + esi + pt, net: st.gross - pf - esi - pt }
}

function slabTax(ti: number, slabs: [number, number][], rebateUnder: number): number {
  let tax = 0
  let prev = 0
  for (const [cap, rate] of slabs) {
    if (ti > prev) tax += ((Math.min(ti, cap) - prev) * rate) / 100
    prev = cap
    if (ti <= cap) break
  }
  if (ti <= rebateUnder) tax = 0
  return Math.round(tax * 1.04)
}

export function taxUnder(regime: 'new' | 'old', gross12: number, declared = 0): number {
  if (regime === 'new') return slabTax(Math.max(0, gross12 - STDDED), TAXSLABS, 1200000)
  return slabTax(Math.max(0, gross12 - OLDSTD - declared), OLDSLABS, 500000)
}
