import type { Order } from '@/data/types'
import { checkRows, searchRows, typeRows, type BoardRow, type OrderForm } from '@/domain/intake/searchForms'
import { targetOf } from '@/domain/intake/takeIn'
import type { Instruction } from '@/domain/intake/intake.api'
import { fieldWords } from '@/domain/orders/orders.map'
import type { Target } from '@/shared/lib/docView'
import { now, wallNow } from '@/shared/lib/clock'
import { MONTHS, TZ2, fmtDate, fmtTime, midnight, toIst, usDate } from '@/shared/lib/format'

export type BoardStage = 'search' | 'typing' | 'qc'

export const BOARD_STAGES: readonly (readonly [BoardStage, string])[] = [
  ['search', 'Searcher'],
  ['typing', 'Typist'],
  ['qc', 'QC'],
]

export const boardStageOf = (here: string): BoardStage => (here === 'search_qc' || here === 'typing_qc' ? 'qc' : here === 'typing' ? 'typing' : 'search')

export const boardRows = (form: OrderForm, stage: BoardStage): BoardRow[] => (stage === 'qc' ? checkRows : stage === 'typing' ? typeRows : searchRows)(form)

const clock = (d: Date) => fmtTime(d).toLowerCase()

const dayOf = (d: Date, today: Date) => {
  const gap = Math.round((midnight(d).getTime() - midnight(today).getTime()) / 864e5)
  return gap === 0 ? 'today' : gap === 1 ? 'tomorrow' : fmtDate(d)
}

export function rushLine(o: Order): string | null {
  if ((o.srv?.tier ?? o.tier) !== 'rush') return null
  const ist = toIst(o.due)
  const today = toIst(o.srv ? wallNow() : now())
  const hours = o.srv?.promiseHours ?? Math.round((o.due.getTime() - o.recv.getTime()) / 36e5)
  return `${hours} hours. Due ${dayOf(ist, today)} ${clock(ist)} ${TZ2}, which is ${usDate(ist) === usDate(o.due) ? '' : `${fmtDate(o.due)} `}${clock(o.due)} for the client.`
}

export const revisedLine = (r: NonNullable<OrderForm['revised']>): string =>
  `Updated from the client's revised order on ${r.at.getDate()} ${MONTHS[r.at.getMonth()] ?? ''}: ${fieldWords(r.fields)}`

export interface Told {
  ins: Instruction
  target: Target
}

export function briefOf(form: OrderForm, stage: BoardStage): { mine: Told[]; rest: Told[] } {
  const all = form.instructions.map((ins, i) => ({ ins, target: targetOf(`instruction-${i}`, 'This instruction', ins.source) }))
  const mine = (t: Told) => t.ins.only_in_email || !t.ins.stages.length || t.ins.stages.includes(stage)
  return { mine: all.filter(mine), rest: all.filter((t) => !mine(t)) }
}

export function spotsOf(form: OrderForm): Target[] {
  const all = [...checkRows(form), ...searchRows(form), ...typeRows(form)].flatMap((r) => (r.target?.document ? [r.target] : []))
  return all.filter((t, i) => all.findIndex((x) => x.key === t.key) === i)
}
