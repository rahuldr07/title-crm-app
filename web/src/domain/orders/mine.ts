import type { Order } from '@/data/types'
import { DOC_REQ, curStageOf, isHeld } from '@/domain/assignment/sla'
import { isOpen } from './orderState'

export const stageNow = (o: Order): string | null => (o.stt === 'upload' ? 'RTS' : curStageOf(o))

export const ownerOf = (o: Order): string | undefined => {
  const stage = stageNow(o)
  return stage ? (o.a[stage] ?? undefined) : undefined
}

export const held = (o: Order): boolean => isOpen(o) && isHeld(o.stt)

export const waitHolderOf = (o: Pick<Order, 'stt' | 'a'>): string | undefined => (o.stt === 'docreq' ? (o.a[DOC_REQ] ?? undefined) : undefined)

export const isMineNow = (o: Order, id: string): boolean => isOpen(o) && (held(o) ? waitHolderOf(o) === id : ownerOf(o) === id)

export const holdsOrWaitsOn = (o: Order, id: string): boolean => isMineNow(o, id) || ownerOf(o) === id
