import type { ReactNode } from 'react'
import type { EditedOrder } from '@/domain/orders/orders'
import { countyName } from '@/domain/counties/counties'
import { useProfile } from '@/domain/company/company'
import { feeLabel } from '@/domain/orders/orderFee'
import { fmtDT } from '@/shared/lib/format'
import { Card } from '@/shared/ui/Card'
import { Zone } from '@/shared/ui/Zone'

const LATER = <span className="italic">To be completed</span>

function Row({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-b border-border py-2.5 min-[640px]:grid-cols-[12rem_minmax(0,1fr)] min-[640px]:gap-4">
      <dt className="font-semibold">{k}</dt>
      <dd className="m-0">{children}</dd>
    </div>
  )
}

export function CommitmentPreview({ o, product, vesting, legal, pricing }: { o: EditedOrder; product: string; vesting: string; legal: string; pricing: boolean }) {
  const { name } = useProfile()
  return (
    <Card padded className="max-w-3xl">
      <article className="grid gap-6 p-2 min-[640px]:p-6">
        <header className="grid gap-1 border-b-2 border-foreground pb-4">
          <span className="text-13 font-semibold">{name}</span>
          <h2 className="m-0 text-page font-bold">Commitment report</h2>
          <span className="text-13">
            {product} for {o.cl} · order <span className="font-mono tabular-nums">{o.id}</span>
          </span>
        </header>
        <section>
          <h3 className="m-0 mb-1 text-lg font-bold">Schedule A</h3>
          <dl className="m-0">
            <Row k="Property">{o.prop || LATER}</Row>
            <Row k="County">{o.co.trim() ? `${countyName(o.co.trim(), o.st)}, ${o.st}` : o.st}</Row>
            <Row k="Title vested in">{vesting || LATER}</Row>
            <Row k="Legal description">{legal ? <span className="whitespace-pre-line">{legal}</span> : LATER}</Row>
          </dl>
        </section>
        <section>
          <h3 className="m-0 mb-1 text-lg font-bold">Schedule B</h3>
          <dl className="m-0">
            <Row k="Requirements">{LATER}</Row>
            <Row k="Exceptions">{LATER}</Row>
          </dl>
        </section>
        <footer className="grid gap-1 text-13">
          <span>
            Received {fmtDT(o.recv)} <Zone z="ET" /> · due {fmtDT(o.due)} <Zone z="ET" />
          </span>
          {pricing ? <span>Fee {feeLabel(o)}</span> : null}
        </footer>
      </article>
    </Card>
  )
}
