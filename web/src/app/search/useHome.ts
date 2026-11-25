import { useMemo } from 'react'
import type { Order } from '@/data/types'
import { curStageOf } from '@/domain/assignment/sla'
import { stageName } from '@/domain/company/naming'
import { statusName } from '@/domain/company/statuses'
import { useSession } from '@/domain/auth/SessionProvider'
import { dueMeta } from '@/domain/orders/orderState'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { recentsOf } from '@/domain/search/recents'
import type { PaletteGroup, PaletteItem } from '@/shared/ui/Palette'
import { homeGroups } from './localSearch'

const ROWS = { queue: false, grows: false, filtered: false }

const orderItem = (o: Order): PaletteItem => {
  const stage = o.stt === 'upload' ? 'RTS' : curStageOf(o)
  const due = dueMeta(o.due, o.sentAt, o.srv?.standing)
  return {
    key: `/orders/${o.id}`,
    label: [o.id, [o.co, o.st].filter(Boolean).join(', ')].filter(Boolean).join(' · '),
    sub: [stage ? stageName(stage) : statusName(o.stt), due.tone === 'done' ? due.rel : due.late ? `${due.late} late` : `due ${due.rel}`].join(' · '),
    hint: o.cl,
  }
}

export function useHome(open: boolean): { groups: PaletteGroup[]; lead: boolean } {
  const { me, can } = useSession()
  const lead = can('all')
  const desk = useOrdersList(useMemo(() => viewQuery('mine-now', { limit: 5 }), []), { ...ROWS, skip: !open || !me })
  const waiting = useOrdersList(useMemo(() => viewQuery('nobody', { limit: 5 }), []), { ...ROWS, skip: !open || !lead })
  const recents = useMemo(() => (open && me ? recentsOf(me.id) : []), [open, me])
  return { groups: homeGroups(me, recents, desk.rows.map(orderItem), waiting.rows.map(orderItem)), lead }
}
