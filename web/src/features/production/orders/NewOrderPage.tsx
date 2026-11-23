import { useEffect, useMemo, useRef, useState } from 'react'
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
import type { NewOrderBody } from '@/domain/orders/orders.api'
import { useOrderPreview } from '@/domain/orders/useOrderPreview'
import { previewView } from '@/domain/orders/orderPreview.map'
import { useStageName } from '@/domain/company/naming'
import { addOrder, allOrders, nextOrderId, pipelineLoad } from '@/domain/orders/orders'
import { previewAssign } from '@/domain/assignment/engine'
import { findCounty } from '@/domain/counties/links'
import { useCoverage } from '@/domain/counties/counties'
import { dueFor, slaRuleFor, tierOf } from '@/domain/assignment/sla'
import { fmtDate, fmtDT, fmtTime, money, TZ } from '@/shared/lib/format'
import { now, wallNow } from '@/shared/lib/clock'
import { statusName } from '@/domain/company/statuses'
import { useClients } from '@/domain/company/clients'
import { priceFor, useClientPrices } from '@/domain/clients/clientPrices'
import { handleMail } from '@/domain/orders/intakeMail'
import { orderFromDraft } from '@/domain/orders/orderFromDraft'
import { duplicateOf, feeFor, mailRead, splitAddress, startingDraft } from './newOrder'
import { senderOf } from './fromMail'
import { lastOrdersView } from './ordersView'
import { newOrderSchema } from './newOrderSchema'
import { Zone } from '@/shared/ui/Zone'
import { ActionBar, Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { NewOrderAside } from './NewOrderAside'
import { NewOrderForm } from './NewOrderForm'
import { Banner } from '@/shared/ui/Banner'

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
  const linked = useSearch({ from: '/orders/new' }).mail
  const mail = server ? undefined : linked
  const read = useMemo(() => mailRead(mail), [mail])
  const held = useRef(false)
  const [sending, setSending] = useState(false)
  const busy = writing || sending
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
  useEffect(() => {
    if (!server || !linked) return
    form.reset(startingDraft(undefined, firstProduct))
    navigate({ to: '/orders/new', search: {}, replace: true, ignoreBlocker: true })
  }, [server, linked, firstProduct, form, navigate])
  const alert = useFormAlert()

  const product = server ? undefined : (PRODUCTS.find((p) => p.id === f.product) ?? PRODUCTS[0])
  const productId = product?.id ?? f.product
  const prices = useClientPrices()
  const productFee = product ? priceFor(f.client, product.id, prices) : 0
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
  const stageName = useStageName()
  const wire = useMemo(() => {
    if (!server) return null
    const client = clients.find((c) => c.n === f.client)
    const wireProduct = currentBook().products.find((p) => p.code === f.product)
    const address = splitAddress(f.addr)
    const where = counties.find((c) => c.n === f.county.trim() && c.st === f.st)
    if (!client?.id || !wireProduct || !address) return null
    const tier: NewOrderBody['tier'] = f.tier === 'priority' || f.tier === 'rush' ? f.tier : 'standard'
    const body: NewOrderBody = {
      client_id: client.id,
      product_id: wireProduct.id,
      tier,
      ...(where?.id ? { county_id: where.id } : {}),
      property_street: address.street,
      property_city: address.city,
      property_state: f.st,
    }
    return body
  }, [server, clients, counties, f.client, f.product, f.addr, f.county, f.st, f.tier])
  const asked = useOrderPreview(wire, server && book.caps.create)
  const live = useMemo(() => (asked.data ? previewView(asked.data, stageName) : null), [asked.data, stageName])
  const liveState = !server || !wire ? 'off' : asked.isError ? 'failed' : asked.data ? 'ready' : 'loading'
  const liveError = asked.error instanceof Error ? asked.error.message : null

  const preview = useMemo(
    () =>
      previewAssign({ pr: f.product, st: f.st, cl: f.client, co: f.county || null }, pipelineLoad()),
    [f.product, f.st, f.client, f.county],
  )

  return (
    <>
      <PageHead
        parent={{ to: '/orders', label: 'Orders', search: lastOrdersView() }}
        title="New order"
        sub={<span className="max-[639px]:hidden">Fill what the client sent. The due time and who gets it are worked out as you type.</span>}
        actions={
          <Btn variant="outline" onClick={() => navigate({ to: '/orders', search: lastOrdersView() })}>
            Cancel
          </Btn>
        }
      />

      <Form
        form={form}
        onSubmit={(d) => {
          if (held.current) return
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
            held.current = true
            setSending(true)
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
                if (out.failure) {
                  held.current = false
                  setSending(false)
                  return alert.fail(out.failure.message)
                }
                const number = out.number
                if (!number) {
                  held.current = false
                  setSending(false)
                  return alert.fail('The server took the order but did not say its number. Look for it in Orders before you create it again.')
                }
                toast({ title: 'Order taken', rec: number, text: `The server set the due date to ${out.due ? fmtDT(etWall(out.due)) : ''} ${TZ}.` })
                await waitForOrder(number)
                navigate({ to: '/orders/$orderId', params: { orderId: number } })
              })
            return
          }
          const id = nextOrderId()
          const refused = addOrder(me, orderFromDraft(d, { id, due: due.at, fee, recv: now() }))
          if (refused) return alert.fail(refused)
          held.current = true
          if (mail) handleMail(me, mail, { order: id })
          toast({ title: 'Order taken', rec: id, text: `Due ${fmtDT(due.at)} ${TZ}.` })
          navigate({ to: '/orders/$orderId', params: { orderId: id } })
        }}
      >
        <div className="tf-formbody">
          <FormAlert alert={alert} bottom={16} />

          {read ? (
            <Banner
              tone="info"
              title={<>Filled from {senderOf(read)}’s email, received {fmtDT(read.t)} <Zone z="ET" /></>}
              action={
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    form.reset(startingDraft(undefined))
                    navigate({ to: '/orders/new', search: {}, replace: true, ignoreBlocker: true })
                  }}
                >
                  Start empty instead
                </Btn>
              }
            >
              Check the fields against the email before you create the order.
            </Banner>
          ) : null}

          {dupe ? (
            <Banner tone="warning" title={<>{f.client} already has an order on this address</>} action={<><Btn
                  variant="outline"
                  size="sm"
                  onClick={() => navigate({ to: '/orders/$orderId', params: { orderId: dupe.id } })}
                >
                  Open it
                </Btn></>}>{dupe.id} — {statusName(dupe.stt)}, due {fmtDT(dupe.due)} <Zone z="ET" />. Placing another may be a
                duplicate.</Banner>
          ) : null}

          <div className="grid items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,1fr)_20rem]">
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
              working={busy}
              live={live}
              liveState={liveState}
              liveError={liveError}
              navigate={navigate}
            />
          </div>
        </div>
        <SaveState zone={TZ} className="max-[1079px]:hidden" />
        <ActionBar className="min-[1080px]:hidden">
          <span className="grid gap-0.5 text-13">
            <b>Due {fmtDate(live ? live.dueEt : due.at)}</b>
            <span className="tabular-nums">
              {fmtTime(live ? live.dueEt : due.at)} ET{pricing && !server ? ` · ${money(fee)}` : ''}
            </span>
            <SaveState zone={TZ} className="contents" />
          </span>
          <Btn submit busy={busy}>
            Create order
          </Btn>
        </ActionBar>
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
