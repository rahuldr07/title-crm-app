import type { ReactNode } from 'react'
import { STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { feeLabel } from '@/domain/orders/orderFee'
import { deliveryOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import { fmtDT, toIst } from '@/shared/lib/format'
import { Avatar } from '@/shared/ui/Avatar'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Zone } from '@/shared/ui/Zone'

export function OrderAside({ o, pricing }: { o: Order; pricing: boolean }) {
  const stageName = useStageName()
  return (
    <aside className="grid content-start gap-4 min-[1080px]:sticky min-[1080px]:top-20">
      <Card>
        <CardHead title="Due" />
        <CardBody>
          <Due at={o.due} sent={deliveryOf(o)} standing={o.srv?.standing} zone="ET" />
          <p className="m-0 mt-2 text-small">
            {fmtDT(toIst(o.due))} <Zone z="IST" />
          </p>
        </CardBody>
      </Card>
      <Card>
        <CardHead title="Summary" />
        <CardBody>
          <KeyValues
            rows={[
              ['Client', o.cl],
              ['Product', o.pr],
              ['County', [o.co, o.st].filter(Boolean).join(', ')],
              ...(pricing ? ([['Fee', <span className="font-mono tabular-nums">{feeLabel(o)}</span>]] as [string, ReactNode][]) : []),
              ...(o.age ? ([['In stage', o.age]] as [string, string][]) : []),
            ]}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHead title="People" />
        {o.srv ? (
          <CardBody>Stage owners are not on the server yet.</CardBody>
        ) : (
          <List bare>
            {STAGES.map((s) => (
              <ListItem
                key={s}
                icon={<Avatar small name={o.a[s] ? whoName(o.a[s]) : null} />}
                title={stageName(s)}
                detail={o.a[s] ? whoName(o.a[s]) : 'Unassigned'}
              />
            ))}
          </List>
        )}
      </Card>
    </aside>
  )
}
