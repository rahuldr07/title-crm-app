import { spanText } from './format'

export type DueTone = 'late' | 'soon' | 'ok' | 'paused' | 'done' | 'canceled'

export const SOON_HOURS = 4

export function dueTone(at: Date, sent: Date | null | undefined, paused: boolean, ref: Date): DueTone {
  if (sent) return 'done'
  if (paused) return 'paused'
  const hours = (at.getTime() - ref.getTime()) / 3600000
  return hours < 0 ? 'late' : hours < SOON_HOURS ? 'soon' : 'ok'
}

export function leftWhenStopped(due: Date, stopped: Date): string {
  const left = due.getTime() - stopped.getTime()
  return `${spanText(Math.abs(left))} ${left < 0 ? 'late' : 'left'} when it stopped`
}
