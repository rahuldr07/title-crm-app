import { halfUp } from './lib'

const H = (n: number, d: number): number => Number(halfUp(BigInt(n), BigInt(d)))

export const NEW_SLABS: [number, number][] = [[400000, 0], [800000, 5], [1200000, 10], [1600000, 15], [2000000, 20], [2400000, 25], [Infinity, 30]]
export const OLD_SLABS: [number, number][] = [[250000, 0], [500000, 5], [1000000, 20], [Infinity, 30]]

export interface TaxOptions {
  relief: boolean
  ten: boolean
}

export function tax(regime: 'new' | 'old', projected: number, declared: number, opts: TaxOptions = { relief: true, ten: true }): number {
  const slabs = regime === 'new' ? NEW_SLABS : OLD_SLABS
  const reduction = (regime === 'new' ? 75000 : 50000) + (regime === 'old' ? declared : 0)
  const base = Math.max(0, projected - reduction)
  const taxable = opts.ten ? H(base, 10) * 10 : base
  const rebate = regime === 'new' ? 1200000 : 500000
  let paise = 0
  let prev = 0
  for (const [cap, rate] of slabs) {
    if (taxable > prev) paise += (Math.min(taxable, cap) - prev) * rate
    prev = cap
    if (taxable <= cap) break
  }
  if (taxable <= rebate) paise = 0
  else if (regime === 'new' && opts.relief) paise = Math.min(paise, (taxable - rebate) * 100)
  return H(paise * 104, 10000)
}

export interface Structure {
  monthly: number
  basic: number
  hra: number
  special: number
  gross: number
  employerPf: number
  gratuity: number
}

export function structure(ctc: number, pfCeiling = 15000): Structure {
  const monthly = H(ctc, 12)
  const basic = H(ctc * 5000, 12 * 10000)
  const hra = H(basic * 4000, 10000)
  const employerPf = H(Math.min(basic, pfCeiling) * 1200, 10000)
  const gratuity = H(basic * 481, 10000)
  const special = Math.max(0, monthly - employerPf - gratuity - basic - hra)
  return { monthly, basic, hra, special, gross: basic + hra + special, employerPf, gratuity }
}

export const professionalTax = (gross: number, month: number): number => (gross <= 0 ? 0 : gross >= 25000 ? (month === 2 ? 300 : 200) : 0)

export const esi = (wages: number, covered: boolean): { employee: number; employer: number } =>
  covered && wages > 0 ? { employee: Math.ceil((wages * 75) / 10000), employer: Math.ceil((wages * 325) / 10000) } : { employee: 0, employer: 0 }

export interface SlipInput {
  ctc: number
  working: number
  lop: number
  minutes: number
  arrears: number
  claims: number
  loans: number
  monthsLeft: number
  calendarMonth: number
  regime: 'new' | 'old'
}

export function slip(i: SlipInput): Record<string, string> {
  const s = structure(i.ctc)
  const part = (v: number) => H(v * (i.working - i.lop), i.working)
  const basic = part(s.basic)
  const hra = part(s.hra)
  const special = part(s.special)
  const fixed = basic + hra + special
  const overtime = i.minutes ? H(2 * s.gross * i.minutes, 480 * i.working) : 0
  const gross = fixed + overtime + i.arrears
  const pf = H(Math.min(basic, 15000) * 1200, 10000)
  const state = esi(gross, s.gross <= 21000).employee
  const pt = professionalTax(gross, i.calendarMonth)
  const left = i.monthsLeft
  const done = 12 - left
  const yearly = tax(i.regime, s.gross * 12, 0)
  const spent = H(yearly, 12) * done
  const projected = s.gross * done + gross + s.gross * (left - 1)
  const tds = Math.max(0, H(tax(i.regime, projected, 0) - spent, left))
  const total = pf + state + pt + tds + i.loans
  return {
    basic: String(basic),
    hra: String(hra),
    special: String(special),
    overtime: String(overtime),
    gross: String(gross),
    pf: String(pf),
    esi: String(state),
    professional_tax: String(pt),
    tds: String(tds),
    total_deductions: String(total),
    net: String(gross - total + i.claims),
  }
}

export const tierHours = (base: number, tier: string): number => {
  if (tier === 'standard') return base
  const floor = Math.min(base, 4)
  const priority = Math.max(floor, H(base, 2))
  if (tier === 'priority') return priority
  return Math.max(Math.min(Math.max(floor, H(base, 4)), priority), floor)
}

export interface Rule {
  cl: string
  pr: string
  h: number
}

export function promise(rules: Rule[], client: string, product: string): number {
  let best = -1
  let hours = 24
  for (const r of rules) {
    const fallback = r.cl.startsWith('—')
    if (!fallback && r.cl !== client) continue
    if (r.pr !== 'Any' && r.pr !== product) continue
    const rank = (fallback ? 0 : 2) + (r.pr === 'Any' ? 0 : 1)
    if (rank > best) {
      best = rank
      hours = r.h
    }
  }
  return hours
}

export const earnedDays = (annual: number, months: number): number => Math.floor((2 * annual * months) / 12) / 2

export interface Taken {
  type: string
  status: string
  days: number
  year: number
}

export function leaveBalance(
  annual: number,
  carry: number,
  type: string,
  joinedYear: number,
  year: number,
  month: number,
  requests: Taken[],
): { earned: number; taken: number; pending: number; left: number } {
  const earned = earnedDays(annual, month)
  const sum = (status: string, y: number) =>
    requests.filter((r) => r.type === type && r.status === status && r.year === y).reduce((t, r) => t + r.days, 0)
  const taken = sum('approved', year)
  const pending = sum('pending', year)
  let opening = 0
  for (let y = joinedYear; y < year; y++) {
    const closing = Math.max(0, opening + annual - sum('approved', y))
    opening = Math.min(carry, closing)
  }
  return { earned, taken, pending, left: Math.max(0, opening + earned - taken - pending) }
}

const shift = (y: number, m: number, d: number, months: number): Date => {
  const index = y * 12 + (m - 1) + months
  const year = Math.floor(index / 12)
  const month = index % 12
  for (let dom = d; dom > 0; dom--) {
    const candidate = new Date(Date.UTC(year, month, dom))
    if (candidate.getUTCMonth() === month) return candidate
  }
  throw new Error('unreachable')
}

export function service(joined: Date, last: Date): { years: number; months: number; days: number } {
  if (last < joined) return { years: 0, months: 0, days: 0 }
  const jy = joined.getUTCFullYear()
  const jm = joined.getUTCMonth() + 1
  const jd = joined.getUTCDate()
  let months = (last.getUTCFullYear() - jy) * 12 + last.getUTCMonth() + 1 - jm
  let anchor = shift(jy, jm, jd, months)
  if (anchor > last) {
    months -= 1
    anchor = shift(jy, jm, jd, months)
  }
  return { years: Math.floor(months / 12), months: months % 12, days: Math.round((last.getTime() - anchor.getTime()) / 86400000) }
}

export function gratuity(basic: number, joined: Date, last: Date): { years: number; amount: number } {
  const s = service(joined, last)
  if (s.years < 5) return { years: s.years, amount: 0 }
  const over = s.months > 6 || (s.months === 6 && s.days > 0)
  const counted = s.years + (over ? 1 : 0)
  return { years: s.years, amount: Math.min(H(basic * 15 * counted, 26), 2000000) }
}

export const overnight = (from: number, to: number): number => (to >= from ? to - from : to - from + 1440)

export const holders = (stage: string, held: Record<string, string>, person: string, pairs: Record<string, string>): string | null => {
  const related = [pairs[stage], ...Object.entries(pairs).filter(([, work]) => work === stage).map(([qc]) => qc)].filter((s): s is string => !!s)
  return related.find((s) => held[s] === person) ?? null
}
