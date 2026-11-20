import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useSearch } from '@tanstack/react-router'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { Chip } from '@/shared/ui/Chip'
import { Field, Fields } from '@/shared/ui/Form'
import { Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { CommitmentPreview } from './CommitmentPreview'
import { List, ListItem } from '@/shared/ui/List'
import { useGo } from '@/shared/hooks/useGo'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { orderLabel, ordersFor, partiesOf, useOrders, workingOn } from '@/domain/orders/orders'
import { FINDINGS_WORK, setOrderField, stageWorkRefusal } from '@/domain/orders/orderWrites'
import { useProducts } from '@/domain/clients/clientBook'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStageName } from '@/domain/company/naming'
import { useOrderBook } from '@/domain/orders/orderBook'
import { useOrderByNumber } from '@/domain/orders/useOrdersServer'
import { packageDocs, reportOrder } from './commitment'

const NOT_ON_SERVER = 'Vesting and the legal description are not on the server yet.'

const TABS = ['Capture', 'Preview', 'Documents'] as const
type Tab = (typeof TABS)[number]

export default function CommitmentReport() {
  const { can, me } = useSession()
  const products = useProducts()
  const [fault, refuse] = useRefusal()
  const orders = ordersFor(me, useOrders())
  const navigate = useGo()
  const stageName = useStageName()
  const search = useSearch({ from: '/commitment' })
  const tab: Tab = TABS.find((t) => t === search.tab) ?? 'Capture'
  const asked = search.order
  const setView = (next: { order?: string; tab?: Tab }) =>
    navigate({ to: '/commitment', search: (prev: Record<string, unknown>) => ({ ...prev, ...next }), replace: true })

  const server = useOrderBook().server
  const held = !asked || orders.some((x) => x.id === asked)
  const lookup = useOrderByNumber(asked ?? '', server && !held)
  if (server && !held)
    return <PageHead title="Commitment report" sub={lookup.loading ? 'Loading the order from the server.' : `${asked} is not an order you can open.`} />
  const o = reportOrder(orders, me, asked)
  if (!o)
    return (
      <PageHead
        title="Commitment report"
        sub={can('all') ? 'No orders yet' : 'You are not on any order'}
      />
    )
  const prod = products.find((p) => p.id === o.pr)
  const product = prod ? `${prod.id} — ${prod.n}` : o.pr
  const onServer = !!o.srv
  const { vesting, legal } = partiesOf(o, workingOn(o.id))
  const captured = [vesting, legal].filter((v) => v.trim()).length
  const locked = onServer ? NOT_ON_SERVER : stageWorkRefusal(me, o.id, FINDINGS_WORK)

  return (
    <>
      <PageHead title="Commitment report" actions={tab === 'Preview' ? <Btn variant="outline" onClick={() => window.print()}>Print or save as PDF</Btn> : undefined} />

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
          <Card>
            <CardBody>
            <Field
              label="Order"
              hint={`Product: ${product}${can('all') ? '' : ` · ${orders.length} order${orders.length === 1 ? '' : 's'} you are on`}`}
            >
              <Select
                field
                mono
                value={o.id}
                onChange={(id) => setView({ order: id })}
                options={orders.map((x) => [x.id, orderLabel(x)] as const)}
              />
            </Field>
            {locked ? <Note top={12} bottom={12}>{locked}</Note> : null}
            <Fields>
              <Field label="Vesting" wide>
                <Input
                  disabled={!!locked}
                  field
                  id="rg-vest"
                  placeholder="Who holds title"
                  value={vesting}
                  onChange={(e) => refuse(setOrderField(me, o.id, 'vs', e.target.value))}
                />
              </Field>
              <Field label="Legal description" wide>
                <Textarea
                  disabled={!!locked}
                  field
                  id="rg-legal"
                  placeholder="Lot, block, plan and recording reference"
                  value={legal}
                  onChange={(e) => refuse(setOrderField(me, o.id, 'ld', e.target.value))}
                />
              </Field>
            </Fields>
            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-3 text-13">
              <span>
                <b>{captured} of 2</b> captured · saved as you type
              </span>
              <LinkButton className="ml-auto" onClick={() => setView({ tab: 'Preview' })}>
                Preview →
              </LinkButton>
            </div>
            </CardBody>
          </Card>
        ) : null}

        {tab === 'Preview' ? <CommitmentPreview o={o} product={product} vesting={vesting} legal={legal} pricing={can('pricing')} /> : null}

        {tab === 'Documents' ? (
          <Card>
            <CardHead title="Package" />
            <List>
              {packageDocs(o).map(({ name, ready, after, cancelled }) => (
                <ListItem
                  key={name}
                  icon={<span className={ready ? 'text-success-strong text-base' : 'text-base'}>{ready ? '✓' : '○'}</span>}
                  title={name}
                  detail={ready ? undefined : cancelled ? 'The order was cancelled' : after ? `Ready once ${stageName(after)} is finished` : 'Goes with the order when sent'}
                  right={<Chip kind={ready ? 'v' : 'n'}>{ready ? 'Ready' : cancelled ? 'Cancelled' : 'Pending'}</Chip>}
                />
              ))}
            </List>
          </Card>
        ) : null}
      </Tabs>
    </>
  )
}
