import { RUNSTEPS } from '@/data/hrms'
import type { TrackState } from '@/shared/ui/Track'

export const runSteps = (current: number): { label: string; state: TrackState; meta: string }[] =>
  RUNSTEPS.map(([label, meta], i) => ({ label, meta, state: i < current ? 'done' : i === current ? 'now' : 'todo' }))
