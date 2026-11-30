import type { PtBands } from '@/data/types'

export interface BandDraft {
  below: string
  amount: string
}

const whole = (text: string): number | null => {
  const n = Number(text.replace(/[,\s]/g, ''))
  return text.trim() && Number.isFinite(n) && n >= 0 ? Math.round(n) : null
}

export function readBands(rows: readonly BandDraft[], top: string): { bands: PtBands } | { problem: string } {
  const slabs: [number, number][] = []
  for (const [i, row] of rows.entries()) {
    const below = whole(row.below)
    const amount = whole(row.amount)
    if (below === null || below === 0) return { problem: `Band ${i + 1} needs the salary it stops under.` }
    if (amount === null) return { problem: `Band ${i + 1} needs an amount. Enter 0 for none.` }
    if (below <= (slabs.at(-1)?.[0] ?? 0)) return { problem: `Band ${i + 1} must stop at a higher salary than the band before it.` }
    slabs.push([below, amount])
  }
  const last = whole(top)
  if (last === null) return { problem: 'Enter what is taken from the highest salaries. Enter 0 for none.' }
  return { bands: { slabs, top: last } }
}

export const bandLines = (bands: PtBands, money: (n: number) => string): string[] => [
  ...bands.slabs.map(([below, amount]) => `${amount ? money(amount) : 'Nothing'} under ${money(below)}`),
  bands.slabs.length ? `${bands.top ? money(bands.top) : 'Nothing'} from ${money(bands.slabs.at(-1)?.[0] ?? 0)}` : `${bands.top ? money(bands.top) : 'Nothing'} at every salary`,
]

export const draftOf = (bands: PtBands | null): { rows: BandDraft[]; top: string } =>
  bands ? { rows: bands.slabs.map(([below, amount]) => ({ below: String(below), amount: String(amount) })), top: String(bands.top) } : { rows: [{ below: '', amount: '0' }], top: '' }
