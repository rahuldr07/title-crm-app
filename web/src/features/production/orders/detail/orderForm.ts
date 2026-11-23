import type { Order } from '@/data/types'
import { checkRows, searchRows, typeRows, type BoardRow, type OrderForm } from '@/domain/intake/searchForms'
import { targetOf } from '@/domain/intake/takeIn'
import type { Instruction } from '@/domain/intake/intake.api'
import { fieldWords } from '@/domain/orders/orders.map'
import type { Target } from '@/shared/lib/docView'
import { MONTHS, TZ, TZ2, fmtDate, fmtTime, toIst, usDate } from '@/shared/lib/format'

export type BoardStage = 'search' | 'typing' | 'qc'

export const BOARD_STAGES: readonly (readonly [BoardStage, string])[] = [
  ['search', 'Searcher'],
  ['typing', 'Typist'],
  ['qc', 'QC'],
]

export const boardStageOf = (here: string): BoardStage => (here === 'search_qc' || here === 'typing_qc' ? 'qc' : here === 'typing' ? 'typing' : 'search')

export const boardRows = (form: OrderForm, stage: BoardStage): BoardRow[] => (stage === 'qc' ? checkRows : stage === 'typing' ? typeRows : searchRows)(form)

export function rushLine(o: Order): string | null {
  if (o.srv?.tier !== 'rush') return null
  const ist = toIst(o.due)
  return `${o.srv.promiseHours} hours. Due ${fmtDate(ist)} ${fmtTime(ist)} ${TZ2}, which is ${usDate(ist) === usDate(o.due) ? '' : `${fmtDate(o.due)} `}${fmtTime(o.due)} ${TZ} for the client.`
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
