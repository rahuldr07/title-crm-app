import { change, logged, type OrderActor, type OrderEdits } from './orders'
import { fieldWords } from './orders.map'
import { fieldRefusal } from './orderWrites'

export function reviseOrder(actor: OrderActor, id: string, edits: Partial<OrderEdits>, fields: readonly string[]): string | null {
  for (const key of Object.keys(edits) as (keyof OrderEdits)[]) {
    const refused = fieldRefusal(actor, id, key)
    if (refused) return refused
  }
  change(id, (w) => ({ ...w, edits: { ...w.edits, ...edits }, events: logged(w, { by: actor.n, what: `Updated from the client's revised order: ${fieldWords(fields)}.`, detail: '' }) }))
  return null
}
