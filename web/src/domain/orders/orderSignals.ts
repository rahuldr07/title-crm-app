import type { Order } from '@/data/types'
import { workingOn } from './orders'

export function orderSignals(o: Order): string[] {
  if (o.srv) return o.srv.charges ? ['charge'] : []
  const w = workingOn(o.id)
  return [...(w.notes.length ? ['note'] : []), ...(w.costs.length ? ['charge'] : [])]
}
