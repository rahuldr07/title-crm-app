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

export const byOrder = (rows: readonly ExceptionRow[]): ExceptionRow[][] => {
  const orders = new Map<string, ExceptionRow[]>()
  for (const r of rows) orders.set(r.e.o.id, [...(orders.get(r.e.o.id) ?? []), r])
  return [...orders.values()]
}
