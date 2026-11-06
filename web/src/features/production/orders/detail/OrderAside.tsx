import type { ReactNode } from 'react'
import { ASSIGN_STAGES, STAGES } from '@/data/org'
import type { Order } from '@/data/types'
import { useStageName } from '@/domain/company/naming'
import { feeLabel } from '@/domain/orders/orderFee'
import { deliveryOf, standingOf } from '@/domain/orders/orderState'
import { whoName } from '@/domain/people/roster'
import { fmtDT, toIst } from '@/shared/lib/format'
import { Avatar } from '@/shared/ui/Avatar'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Zone } from '@/shared/ui/Zone'

function DueLine({ o }: { o: Order }) {
  return (
    <>
      <Due at={o.due} sent={deliveryOf(o)} standing={standingOf(o)} zone="ET" />
      <p className="m-0 mt-2 text-13">
        {fmtDT(toIst(o.due))} <Zone z="IST" />
      </p>
    </>
  )
}

export function OrderGlance({ o, actions, className }: { o: Order; actions: ReactNode; className: string }) {
  return (
    <Card className={className}>
      <CardHead title="Due" />
      <CardBody>
        <DueLine o={o} />
        {actions ? <div className="mt-3 flex flex-wrap gap-2">{actions}</div> : null}
      </CardBody>
    </Card>
  )
}

export function OrderAside({ o, pricing, people }: { o: Order; pricing: boolean; people: boolean }) {
  const stageName = useStageName()
  const facts: [string, ReactNode][] = [
    ...(pricing ? ([['Fee', <span className="font-mono tabular-nums">{feeLabel(o)}</span>]] as [string, ReactNode][]) : []),
    ...(o.age ? ([['In stage', o.age]] as [string, string][]) : []),
  ]
  return (
    <aside className="grid content-start gap-4 min-[1080px]:sticky min-[1080px]:top-20">
      <Card className="max-[1079px]:hidden">
        <CardHead title="At a glance" />
        <CardBody>
          <DueLine o={o} />
          {facts.length ? (
            <div className="mt-3">
              <KeyValues rows={facts} />
            </div>
          ) : null}
        </CardBody>
      </Card>
      {facts.length ? (
        <Card className="min-[1080px]:hidden">
          <CardBody>
            <KeyValues rows={facts} />
          </CardBody>
        </Card>
      ) : null}
      {people ? (
        <Card>
          <CardHead title="People" />
          {o.srv ? (
            <CardBody>Stage owners are not on the server yet.</CardBody>
          ) : (
            <List bare>
              {STAGES.filter((s) => ASSIGN_STAGES.includes(s) || o.a[s]).map((s) => (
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
      ) : null}
    </aside>
  )
}
