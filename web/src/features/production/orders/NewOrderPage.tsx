import { useEffect, useMemo } from 'react'
import { useWatch } from 'react-hook-form'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { useSession } from '@/domain/auth/SessionProvider'
import { useSearch } from '@tanstack/react-router'
import { PRODUCTS } from '@/data/catalog'
import { currentBook, useProducts } from '@/domain/clients/clientBook'
import { orderRefusal, useOrderBook } from '@/domain/orders/orderBook'
import { useOrderWrites, useOrderWritesPending, waitForOrder } from '@/domain/orders/useOrdersServer'
import { etWall } from '@/domain/orders/orders.map'
import { addOrder, allOrders, nextOrderId, pipelineLoad } from '@/domain/orders/orders'
import { previewAssign } from '@/domain/assignment/engine'
import { findCounty } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import { dueFor, slaRuleFor, tierOf } from '@/domain/assignment/sla'
import { fmtDT, TZ } from '@/shared/lib/format'
import { now, wallNow } from '@/shared/lib/clock'
import { statusName } from '@/domain/company/statuses'
import { useClients } from '@/domain/company/clients'
import { duplicateOf, feeFor, orderFromDraft, splitAddress, startingDraft } from './newOrder'
import { newOrderSchema } from './newOrderSchema'
import { Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { NewOrderAside } from './NewOrderAside'
import { NewOrderForm } from './NewOrderForm'

function NewOrder() {
  const clients = useClients()
  const navigate = useGo()
  const { toast } = useUi()
  const { can, me } = useSession()
  const book = useOrderBook()
  const server = book.server
  const writes = useOrderWrites()
  const writing = useOrderWritesPending()
  const served = useProducts()
  const { counties } = useCoverage()
  const pricing = can('pricing')
  const { mail } = useSearch({ from: '/orders/new' })
  const form = useZodForm(newOrderSchema, useMemo(() => startingDraft(mail, server ? served[0]?.id : undefined), [mail, server, served]))
  const f = useWatch({ control: form.control, compute: (v) => v })
  const firstProduct = served[0]?.id
  useEffect(() => {
    if (server && firstProduct && !served.some((p) => p.id === form.getValues('product'))) form.setValue('product', firstProduct)
  }, [server, served, firstProduct, form])
  const firstClient = clients.find((c) => c.active !== false)?.n
  useEffect(() => {
    if (server && firstClient && !clients.some((c) => c.n === form.getValues('client'))) form.setValue('client', firstClient)
  }, [server, clients, firstClient, form])
  const alert = useFormAlert()

  const product = server ? undefined : (PRODUCTS.find((p) => p.id === f.product) ?? PRODUCTS[0])
  const productId = product?.id ?? f.product
  const productFee = product?.fee ?? 0
  const tier = tierOf(f.tier)
  const sla = slaRuleFor(f.client, f.product)
  const terms = clients.find((c) => c.n === f.client)
  const due = useMemo(
    () => dueFor(f.client, f.product, f.tier, terms, server ? etWall(wallNow().toISOString()) : undefined),
    [f.client, f.product, f.tier, terms, server],
  )
  const county = f.county ? findCounty(f.county, f.st) : undefined
  const fee = feeFor(productFee, tier.up)
  const dupe = duplicateOf(f, allOrders)

  const preview = useMemo(
    () =>
      previewAssign({ pr: f.product, st: f.st, cl: f.client, co: f.county || null }, pipelineLoad()),
    [f.product, f.st, f.client, f.county],
  )

  return (
    <>
      <PageHead
        parent={{ to: '/orders', label: 'Orders' }}
        title="New order"
        sub="Everything on the right updates as you type — the due date, the coverage, and who would pick it up."
      />

      <Form
        form={form}
        onSubmit={(d) => {
          if (server) {
            const denied = orderRefusal('create', 'Taking in a new order')
            if (denied) return alert.fail(denied)
            const client = clients.find((c) => c.n === d.client)
            const wireProduct = currentBook().products.find((p) => p.code === d.product)
            const address = splitAddress(d.addr)
            if (!client?.id) return alert.fail('That client is not on the server. Pick one from the list.')
            if (!wireProduct) return alert.fail('That product is not on the server. Pick one from the list.')
            if (!address) return alert.fail('Write the address as street, city, so the server can file both.')
            const where = counties.find((c) => c.n === d.county.trim() && c.st === d.st)
            if (!where?.id) return alert.fail(`${d.county}, ${d.st} is not in the county record on the server. Pick a county from the list.`)
            alert.clear()
            void writes
              .create({
                client_id: client.id,
                product_id: wireProduct.id,
                tier: d.tier === 'priority' || d.tier === 'rush' ? d.tier : 'standard',
                county_id: where.id,
                property_street: address.street,
                property_city: address.city,
                property_state: d.st,
                ...(d.ref.trim() ? { client_file_number: d.ref.trim() } : {}),
              })
              .then(async (out) => {
                if (out.failure) return alert.fail(out.failure.message)
                const number = out.number ?? ''
                toast(`${number || 'The order'} taken — the server set the due date to ${out.due ? fmtDT(etWall(out.due)) : ''} ${TZ}`)
                if (number) await waitForOrder(number)
                navigate({ to: '/orders/$orderId', params: { orderId: number } })
              })
            return
          }
          const id = nextOrderId()
          const refused = addOrder(me, orderFromDraft(d, { id, due: due.at, fee, recv: now() }))
          if (refused) return alert.fail(refused)
          toast(`${id} taken — due ${fmtDT(due.at)} ${TZ}`)
          navigate({ to: '/orders/$orderId', params: { orderId: id } })
        }}
      >
        <FormAlert alert={alert} bottom={16} />

        {dupe ? (
          <div className="bnr r">
            <span className="bi">⚑</span>
            <div>
              <div className="bt">{f.client} already has an order on this address</div>
              {dupe.id} — {statusName(dupe.stt)}, due {fmtDT(dupe.due)} {TZ}. Placing another may be a
              duplicate.
            </div>
            <div className="ba">
              <Btn
                variant="ghost"
                small
                onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: dupe.id } })}
              >
                Open it
              </Btn>
            </div>
          </div>
        ) : null}

        <div className="two">
          <NewOrderForm clients={clients} pricing={pricing} server={server} />
          <NewOrderAside
            f={f}
            due={due}
            terms={terms}
            sla={sla}
            tier={tier}
            productId={productId}
            productFee={productFee}
            fee={fee}
            county={county}
            preview={preview}
            pricing={pricing}
            server={server}
            working={writing}
            navigate={navigate}
          />
        </div>
      </Form>
    </>
  )
}

export default function NewOrderRoute() {
  return (
    <RequireCap cap="all">
      <NewOrder />
    </RequireCap>
  )
}
