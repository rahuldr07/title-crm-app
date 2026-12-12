import { useMemo } from 'react'
import { useRules } from '@/domain/assignment/RulesProvider'
import { useLevels } from '@/domain/assignment/levels'
import { useSession } from '@/domain/auth/SessionProvider'
import { useClients } from '@/domain/company/clients'
import { useDepartments } from '@/domain/company/departments'
import { stageName, useNaming } from '@/domain/company/naming'
import { useProducts } from '@/domain/clients/clientBook'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { useOrders } from '@/domain/orders/orders'
import { receivedOn } from '@/domain/orders/received'
import { seedNobody } from '@/domain/orders/unplaced'
import { useStaff } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'
import { staffZoneName } from '@/shared/lib/ist'
import { GivenView } from './GivenView'
import { seedGiven } from './givenDay'

export function SeedGiven() {
  const { me } = useSession()
  const book = useRules()
  const orders = useOrders()
  const staff = useStaff()
  const loads = useDayLoads(staff)
  const depts = useDepartments()
  const naming = useNaming()
  const clients = useClients()
  const products = useProducts()
  const { levelOf } = useLevels(me)
  const day = iso(now())
  const plan = book.board.run.assigns
  const data = useMemo(
    () =>
      seedGiven({
        day,
        zone: staffZoneName(),
        orders: receivedOn(orders, day),
        plan,
        staff,
        depts,
        rules: book.rules,
        loads,
        clientName: (code) => clients.find((c) => c.n === code)?.dn ?? code,
        productName: (code) => products.find((p) => p.id === code)?.n ?? code,
        stageName: (stage) => stageName(stage, naming),
        levelOf: (id) => levelOf(id)?.n ?? null,
      }),
    [day, orders, plan, staff, depts, book.rules, loads, clients, products, naming, levelOf],
  )
  return <GivenView data={data} day={day} today={day} loading={false} error={null} min={day} max={day} nobody={seedNobody(now()).startNow} mayGive={false} waiting={0} />
}
