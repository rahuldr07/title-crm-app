import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import type { ReactNode } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { orderLabel, ordersFor, partiesOf, useOrders, workingOn } from '@/domain/orders/orders'
import { FINDINGS_WORK, setOrderField, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { countyName } from '@/domain/counties/counties'
import { useProducts } from '@/domain/clients/clientBook'
import { feeLabel } from '@/domain/orders/orderFee'
import { fmtDT } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { Zone } from '@/shared/ui/Zone'

const NOT_ON_SERVER = 'This order is on the server, which does not hold vesting or the legal description yet, so they are not captured here.'

const TABS = ['Capture', 'Preview', 'Documents'] as const
type Tab = (typeof TABS)[number]

export default function CommitmentReport() {
  const { can, me } = useSession()
  const products = useProducts()
  const [fault, refuse] = useRefusal()
  const orders = ordersFor(me, useOrders())
  const navigate = useGo()
  const search = useSearch({ from: '/commitment' })
  const tab: Tab = TABS.find((t) => t === search.tab) ?? 'Capture'
  const asked = search.order
  const setView = (next: { order?: string; tab?: Tab }) =>
    navigate({ to: '/commitment', search: (prev: Record<string, unknown>) => ({ ...prev, ...next }), replace: true })

  const o = orders.find((x) => x.id === asked) ?? orders[0]
  if (!o)
    return (
      <PageHead
        title="Commitment report"
        sub={can('all') ? 'There are no orders to build a commitment from.' : 'You are not on any order, so there is none to build a commitment from.'}
      />
    )
  const prod = products.find((p) => p.id === o.pr)
  const product = prod ? `${prod.id} — ${prod.n}` : o.pr
  const onServer = !!o.srv
  const { vesting, legal } = partiesOf(o, workingOn(o.id))
  const locked = onServer ? NOT_ON_SERVER : stageWorkRefusal(me, o.id, FINDINGS_WORK)

  const docs = [
    ['Search package', true],
    ['Vesting deed', true],
    ['Open mortgages', true],
    ['Judgment and lien report', !!o.a['Search QC']],
    ['Tax status', !!o.a['Typing']],
    ['Cover letter', o.srv ? o.srv.standing === 'done' : !!o.done],
  ] as [string, boolean][]

  return (
    <>
      <PageHead
        title="Commitment report"
        sub="The commitment a client receives, built from the completed order’s own fields."
      />

      <Fault text={fault} />
      <Fault
        text={
          asked && o.id !== asked
            ? `${asked} is not one you can open, so ${o.id} is shown instead. ${can('all') ? 'Check the order number.' : 'Ask whoever runs your department to put you on it.'}`
            : null
        }
      />
      <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setView({ tab: t })}>
        {tab === 'Capture' ? (
          <Card padded>
            <CardHead title="Which order" />
            <Fields>
              <Field
                label="Order"
                hint={can('all') ? undefined : `The ${orders.length} order${orders.length === 1 ? '' : 's'} you are on. Your account cannot see the rest.`}
              >
                <Select
                  field
                  mono
                  value={o.id}
                  onChange={(id) => setView({ order: id })}
                  options={orders.map((x) => [x.id, orderLabel(x)] as const)}
                />
              </Field>
              <Field label="Product">
                <Input field readOnly value={product} />
              </Field>
              <Field label="Vesting" wide hint={locked ?? undefined}>
                <Input
                  disabled={!!locked}
                  field
                  id="rg-vest"
                  placeholder="not captured — who holds title"
                  value={vesting}
                  onChange={(e) => refuse(setOrderField(me, o.id, 'vs', e.target.value))}
                />
              </Field>
              <Field label="Legal description" wide hint={locked ?? undefined}>
                <Textarea
                  disabled={!!locked}
                  field
                  id="rg-legal"
                  placeholder="not captured — lot, block, plan and recording reference"
                  value={legal}
                  onChange={(e) => refuse(setOrderField(me, o.id, 'ld', e.target.value))}
                />
              </Field>
            </Fields>
          </Card>
        ) : null}

        {tab === 'Preview' ? (
          <Card padded>
            <CardHead title={`${o.pr} — ${o.id}`} actions={<Chip kind="b">{o.cl}</Chip>} />
            <div className="mt-4">
              <KeyValues
                rows={[
                  ['Order number', <span className="font-mono tabular-nums">{o.id}</span>],
                  ['Client', o.cl],
                  ['Product', product],
                  ['Property', o.prop],
                  ['County', o.co.trim() ? `${countyName(o.co.trim(), o.st)}, ${o.st}` : o.st],
                  ['Received', <span className="font-mono tabular-nums">{fmtDT(o.recv)} <Zone z="ET" /></span>],
                  ['Due', <span className="font-mono tabular-nums">{fmtDT(o.due)} <Zone z="ET" /></span>],
                  ...(can('pricing') ? [['Fee', <span className="font-mono tabular-nums">{feeLabel(o)}</span>] as [string, ReactNode]] : []),
                  ['Vesting', vesting || '—'],
                  ['Legal description', legal || '—'],
                ]}
              />
            </div>

          </Card>
        ) : null}

        {tab === 'Documents' ? (
          <Card>
            <CardHead title="Documents in the package" />
            <List>
              {docs.map(([name, ready]) => (
                <ListItem
                  key={name}
                  icon={<span className={ready ? 'text-success-strong text-base' : 'text-base'}>{ready ? '✓' : '○'}</span>}
                  title={name}
                  detail={ready ? 'Ready to send' : 'Waiting on an earlier stage'}
                  right={<Chip kind={ready ? 'v' : 'n'}>{ready ? 'Ready' : 'Pending'}</Chip>}
                />
              ))}
            </List>
          </Card>
        ) : null}
      </Tabs>
    </>
  )
}
