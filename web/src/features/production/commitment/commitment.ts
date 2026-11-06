import { ASSIGN_STAGES } from '@/data/org'
import type { Person } from '@/data/types'
import { curIdx } from '@/domain/assignment/sla'
import type { EditedOrder } from '@/domain/orders/orders'
import { ownerOf } from '@/domain/orders/ordersFilter'

const PACKAGE: [string, string | null][] = [
  ['Search package', 'Search'],
  ['Vesting deed', 'Search'],
  ['Open mortgages', 'Search'],
  ['Judgment and lien report', 'Search QC'],
  ['Tax status', 'Typing'],
  ['Cover letter', null],
]

export interface PackageDoc {
  name: string
  ready: boolean
  after: string | null
  cancelled: boolean
}

export function packageDocs(o: EditedOrder): PackageDoc[] {
  const cancelled = o.srv ? o.srv.standing === 'canceled' : o.stt === 'canc'
  const sent = o.srv ? o.srv.standing === 'done' : !!o.done
  const at = sent ? ASSIGN_STAGES.length : curIdx(o)
  return PACKAGE.map(([name, after]) => ({
    name,
    after,
    cancelled,
    ready: !cancelled && (after ? at > ASSIGN_STAGES.indexOf(after) : sent),
  }))
}

export const reportOrder = <T extends EditedOrder>(orders: readonly T[], me: Pick<Person, 'id'>, asked: string | undefined): T | undefined =>
  orders.find((x) => x.id === asked) ?? orders.find((x) => ownerOf(x) === me.id) ?? orders[0]
