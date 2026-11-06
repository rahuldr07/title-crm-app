import { COVSTAGES } from '@/data/org'
import type { Person } from '@/data/types'
import type { Exception } from '@/domain/assignment/engine'
import { covOK } from '@/domain/assignment/ruleText'
import { orderPlan } from '@/domain/assignment/sla'
import { orderAsEdited, orderById, type EditedOrder } from '@/domain/orders/orders'

export const EXCLUSION: Record<Exception['why'], [string, 'warn' | 'bad', string]> = {
  unplaced: [
    'Not given to anyone yet',
    'bad',
    'No rule held these back: nobody has been put on them. They are on orders that came in before placement ran, a stage someone cleared, or Doc Req entered with nobody on it. Pick a person, or open the order and use Assign all.',
  ],
  capacity: ['Everyone at their daily target', 'warn', 'Raising a target or adding someone to the department clears all of these.'],
  self: [
    'Would be self-review',
    'warn',
    'The person free for the QC is the one who did the work, and nobody checks their own. Assign someone else from the department.',
  ],
  unavailable: ['Nobody available', 'bad', 'Everyone in that department is on leave or off shift today.'],
  coverage: [
    'Nobody covers that place or product',
    'bad',
    'This is not a roster problem — the people are there, they are simply not qualified for that state, county or product. Widening somebody’s coverage clears the whole group.',
  ],
  'no-dept': ['No one in the department', 'bad', 'Nobody is a member of that department at all.'],
}

export const outsideCoverage = (e: Exception, p: Person): boolean => COVSTAGES.includes(e.stage) && !covOK(p.id, e)

export interface ExceptionRow {
  e: Exception
  id: string
  order: EditedOrder | undefined
  by: Date | null
  behind: boolean
  people: Person[]
}

const when = (r: ExceptionRow): number => +(r.order?.due ?? 0)

export const exceptionRows = (list: readonly Exception[], everyone: readonly Person[]): ExceptionRow[] =>
  list
    .map((e) => {
      const base = orderById(e.o.id)
      const order = base ? orderAsEdited(base) : undefined
      const cp = order ? orderPlan(order).rows.find((r) => r.stage === e.stage) : undefined
      return {
        e,
        id: `${e.o.id}|${e.stage}`,
        order,
        by: cp?.at ?? null,
        behind: !!cp?.behind,
        people: everyone
          .filter((s) => s.dep.includes(e.stage) && s.active !== false)
          .sort((a, b) => Number(covOK(b.id, e)) - Number(covOK(a.id, e))),
      }
    })
    .sort((a, b) => when(a) - when(b) || +(a.by ?? when(a)) - +(b.by ?? when(b)))

export const byCause = (rows: readonly ExceptionRow[]): [Exception['why'], ExceptionRow[]][] => {
  const groups = new Map<Exception['why'], ExceptionRow[]>()
  for (const r of rows) groups.set(r.e.why, [...(groups.get(r.e.why) ?? []), r])
  return [...groups]
}
