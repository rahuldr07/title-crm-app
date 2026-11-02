export type DueTone = 'late' | 'soon' | 'ok' | 'paused' | 'done' | 'canceled'

export const SOON_HOURS = 4

export function dueTone(at: Date, sent: Date | null | undefined, paused: boolean, ref: Date): DueTone {
  if (sent) return 'done'
  if (paused) return 'paused'
  const hours = (at.getTime() - ref.getTime()) / 3600000
  return hours < 0 ? 'late' : hours < SOON_HOURS ? 'soon' : 'ok'
}
