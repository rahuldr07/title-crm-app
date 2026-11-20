import { COVSTAGES } from '@/data/org'
import type { Person } from '@/data/types'
import type { Exception } from '@/domain/assignment/engine'
import { covOK } from '@/domain/assignment/ruleText'

export const EXCLUSION: Record<Exception['why'], [string, 'warn' | 'bad', string]> = {
  unplaced: [
    'Not given to anyone yet',
    'bad',
    'No rule held these back. Pick a person, or use Assign all on the order.',
  ],
  capacity: ['Everyone at their daily target', 'warn', 'Raise a target or add someone to the department.'],
  self: [
    'Would be self-review',
    'warn',
    'The free QC person did the work. Pick someone else.',
  ],
  unavailable: ['Nobody available', 'bad', 'All on leave or off shift today.'],
  coverage: [
    'Nobody covers that place or product',
    'bad',
    'Nobody is qualified for that state, county or product. Widen someone’s coverage.',
  ],
  'no-dept': ['No one in the department', 'bad', 'The department has no members.'],
}

export const outsideCoverage = (e: Exception, p: Person): boolean => COVSTAGES.includes(e.stage) && !covOK(p.id, e)
