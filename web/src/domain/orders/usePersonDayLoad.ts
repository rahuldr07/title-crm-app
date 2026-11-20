import { useServerCapacity, useStaffWork } from '@/domain/assignment/useAssignmentServer'
import { useOrderBook } from './orderBook'
import { loadFromServer, useDayLoad, type DayItem, type DayLoad } from './dayLoad'
import { stageLabel } from './stageLabel'
import { useOrders } from './orders'
import { useOrdersByNumber } from './useOrdersServer'

export function usePersonDayLoad(person: { id: string; cap: number; open: number } | undefined): DayLoad {
  const seed = useDayLoad(person)
  const orders = useOrders()
  const server = useOrderBook().server
  const row = useServerCapacity().data?.people.find((r) => r.staff_member_id === person?.id)
  const work = useStaffWork(server ? person?.id : undefined).data
  useOrdersByNumber(work?.items.map((i) => i.number) ?? [])
  const items = (work?.items ?? []).flatMap((i): DayItem[] => {
    const o = orders.find((x) => x.id === i.number)
    return o ? [{ o, stage: stageLabel(i.stage), fin: i.status === 'finished', hr: o.recv.getHours() }] : []
  })
  return server ? loadFromServer(row, person?.cap ?? 0, items) : seed
}
