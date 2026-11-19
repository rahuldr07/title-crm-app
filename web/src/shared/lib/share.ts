export function share(value: number, max: number): number {
  const pct = Math.round((value / max) * 100)
  return max > 0 && Number.isFinite(pct) ? Math.min(100, Math.max(0, pct)) : 0
}
