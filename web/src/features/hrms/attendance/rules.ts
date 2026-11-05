export function parseDuration(text: string): number | null {
  const t = text.trim()
  const hm = /^(\d{1,3}):(\d{2})$/.exec(t)
  if (hm) {
    const m = Number(hm[2])
    return m < 60 ? Number(hm[1]) * 60 + m : null
  }
  return /^\d{1,3}(\.\d+)?$/.test(t) ? Math.round(Number(t) * 60) : null
}

export const durationText = (mins: number) => `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`
