import type { EmploymentCode, StageCode, WireCandidate } from './hiring.api'

export const PIPELINE: readonly StageCode[] = ['applied', 'screened', 'interview', 'offer', 'verification', 'joined']

export const STAGE_LABEL: Record<StageCode, string> = {
  applied: 'Applied',
  screened: 'Screened',
  interview: 'Interview',
  offer: 'Offer',
  verification: 'Verification',
  joined: 'Joined',
  rejected: 'Rejected',
}

export const EMPLOYMENT_LABEL: Record<EmploymentCode, string> = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', intern: 'Intern' }

export const nextStage = (stage: StageCode): StageCode | null => {
  const at = PIPELINE.indexOf(stage)
  return at < 0 ? null : (PIPELINE[at + 1] ?? null)
}

export type CandidateAction = 'join' | 'open' | 'advance' | 'reopen' | 'none'

export function actionFor(c: Pick<WireCandidate, 'stage' | 'staff_member_id'>): CandidateAction {
  if (c.staff_member_id) return 'open'
  if (c.stage === 'verification') return 'join'
  if (c.stage === 'rejected') return 'reopen'
  return nextStage(c.stage) ? 'advance' : 'none'
}

export function openingProblems(d: { title: string; seats: number; reason: string }): { field: 'title' | 'seats' | 'reason'; message: string }[] {
  const found: [('title' | 'seats' | 'reason'), string | null][] = [
    ['title', d.title.trim() ? null : 'A title: it is what a candidate applies to.'],
    ['seats', !Number.isInteger(d.seats) || d.seats < 1 ? 'At least one seat.' : d.seats > 50 ? `${d.seats} seats in one opening is almost certainly a typo.` : null],
    ['reason', d.reason.trim() ? null : 'The reason. Whoever approves this did not feel the pressure that caused it.'],
  ]
  return found.flatMap(([field, message]) => (message ? [{ field, message }] : []))
}

export const years = (v: string): string => {
  const n = Number(v)
  return Number.isInteger(n) ? String(n) : v
}

const SLICE_NAME: Record<string, string> = { openings: 'openings', candidates: 'candidates' }

export const unreadNames = (slices: readonly string[]): string => slices.map((k) => SLICE_NAME[k] ?? k).join(', ')
