import { fmtDate } from '@/shared/lib/format'
import type { LateDay } from '@/domain/orders/metrics'

export const dayName = (d: Date) => fmtDate(d).slice(0, 5)

export function yTicks(peak: number): number[] {
  const top = Math.max(1, peak)
  const power = 10 ** Math.floor(Math.log10(top / 4 || 1))
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s * 4 >= top) ?? power * 10
  const steps = Math.max(1, Math.ceil(top / Math.max(1, step)))
  return Array.from({ length: steps + 1 }, (_, i) => i * Math.max(1, step))
}

export function xTicks(n: number): number[] {
  const every = Math.max(2, Math.ceil(n / 8))
  return Array.from({ length: n }, (_, i) => i).filter((i) => (n - 1 - i) % every === 0)
}

export const dayTip = (d: LateDay) =>
  `${dayName(d.day)}: ${d.total ? `${d.total} delivered, ${d.late ? `${d.late} late` : 'all on time'}` : 'nothing delivered'}`
