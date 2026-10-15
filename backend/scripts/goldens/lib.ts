import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Case {
  id: string
  input: unknown
  output: unknown
  python?: unknown
  why?: string
}

export interface Golden {
  fixture?: unknown
  cases: Case[]
}

const here = dirname(fileURLToPath(import.meta.url))
export const OUT = resolve(here, '../../tests/golden')

export const NOW = new Date('2026-08-03T17:30:00.000Z')

export const money = (n: number): string => n.toFixed(2)
export const rupees = (n: number): string => String(Math.round(n) + 0)
export const day = (d: Date): string => d.toISOString().slice(0, 10)

const written: string[] = []

export function emit(name: string, golden: Golden): void {
  const file = resolve(OUT, `${name}.json`)
  mkdirSync(dirname(file), { recursive: true })
  const ids = new Set<string>()
  for (const c of golden.cases) {
    if (ids.has(c.id)) throw new Error(`${name}: duplicate case id ${c.id}`)
    ids.add(c.id)
    if (c.python !== undefined && JSON.stringify(c.python) === JSON.stringify(c.output))
      throw new Error(`${name}: ${c.id} overrides with the same value`)
    if ((c.python === undefined) !== (c.why === undefined)) throw new Error(`${name}: ${c.id} needs python and why together`)
  }
  const head = golden.fixture === undefined ? '' : `  "fixture": ${JSON.stringify(golden.fixture)},\n`
  const lines = golden.cases.map((c) => '    ' + JSON.stringify(c))
  writeFileSync(file, `{\n${head}  "cases": [\n${lines.join(',\n')}\n  ]\n}\n`)
  written.push(name)
  const diverging = golden.cases.filter((c) => c.why !== undefined).length
  console.log(`${name}: ${golden.cases.length} cases, ${diverging} diverge`)
}

export const summary = (): string[] => written

export function diverge(c: Case, python: unknown, why: string): Case {
  return JSON.stringify(python) === JSON.stringify(c.output) ? c : { ...c, python, why }
}

export const scaled = (text: string, places: number): bigint => {
  const negative = text.trim().startsWith('-')
  const [whole = '0', fraction = ''] = text.trim().replace('-', '').split('.')
  if (fraction.length > places) throw new Error(`${text} has more than ${places} places`)
  const value = BigInt(whole + fraction.padEnd(places, '0'))
  return negative ? -value : value
}

export const halfUp = (n: bigint, d: bigint): bigint => {
  const sign = n < 0n ? -1n : 1n
  const a = n < 0n ? -n : n
  return sign * ((2n * a + d) / (2n * d))
}

export const ceilDiv = (n: bigint, d: bigint): bigint => (n + d - 1n) / d

export const cents = (value: bigint, places: number): string => {
  const c = places > 2 ? halfUp(value, 10n ** BigInt(places - 2)) : value * 10n ** BigInt(2 - places)
  const negative = c < 0n
  const a = negative ? -c : c
  return `${negative ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`
}

export const DEFECTS = {
  rounding:
    'Section 13, Math.round: a float product drops a half (25000 * 4.81 / 100 is 1202.4999999999998, 1.005 * 100 is 100.49999999999999) and basic was rounded from an already rounded month; Decimal with the named rounding rule rounds half up, once.',
  negativeHalf:
    'Section 13, Math.round: halves round towards +infinity, so -0.5 reads as Zero and -2.5 as Minus Two; Decimal rounds half away from zero.',
  overnight:
    'Section 13, worked(): same-day arithmetic gives an overnight shift 0 hours; a shift is a start plus a duration.',
  leaveRounding:
    'Section 13, Math.round: 4.5 earned days became 5; accrual is quota x months / 12 rounded down to the half day.',
  leaveYear:
    'Section 13, leave year: leave from an earlier year was counted against this year and the carry-forward cap was never applied; a balance is scoped to the leave year with the cap carried in.',
  tierFloor:
    'P5 (PRD-corrections): priority is half and rush a quarter of the promise, never below 4 hours and never slower than the tier above; the prototype floored at 1 hour.',
  defaultRow:
    'Section 13 (default promise): the fallback was the first default row even when that row was for one product, so a 20Y default of 72h answered every unmatched product; the fallback is the default row that covers any product.',
  professionalTax:
    'Section 13, rounding table: every slab comes from the effective-dated state table (PRD D3); Karnataka charges nothing under 25,000 and 300 in February, where the prototype charged a flat 200 on any pay.',
  esiRounding:
    'Section 13, rounding table: ESI contributions round up to the next rupee (INR_UP); the prototype used Math.round.',
  esiCoverage:
    'Section 13, rounding table (PRD D3): ESI coverage is decided on the structure gross and held for the contribution period; the prototype tested each month\'s reduced pay.',
  marginalRelief:
    'Section 13, rounding table (PRD D3): the new regime has marginal relief just above the rebate limit and taxable income rounds to 10 rupees; the prototype taxed the full slab amount.',
  tdsTrueUp:
    'Section 13, closed pay run: monthly TDS is projected annual tax less tax already deducted, over the months left; the prototype divided a flat annual figure by 12.',
  overtimeFloor:
    'Section 13, rounding table (PRD D3): overtime pays at least twice the normal rate (Code on Wages section 14); the prototype paid 1x.',
  gratuityYears:
    'Section 13, rounding table (PRD D3): gratuity is 15/26 of basic per completed year, a part year over six months counted as a year, from the statutory row; the prototype floored 365.25-day years.',
  selfReview:
    'TASKS P3 and ARCHITECTURE section 11: self-review is blocked in both directions, so whoever checks a stage cannot hold the stage they check, and the reverse; the prototype blocked one direction.',
} as const

export const joinWhy = (...reasons: string[]): string => [...new Set(reasons)].join(' | ')
