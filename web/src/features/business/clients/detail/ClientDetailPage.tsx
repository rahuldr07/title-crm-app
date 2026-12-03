import { useMemo, useState, type ReactNode } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { Note } from '@/shared/ui/Layout'
import { Fault } from '@/shared/ui/Fault'
import { useUi } from '@/shared/ui/UiProvider'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { owedFirst } from '@/shared/editors/invoices/owedFirst'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { iso, money, monthLabel } from '@/shared/lib/format'
import { now, wallNow } from '@/shared/lib/clock'
import { PRODUCTS } from '@/data/catalog'
import { CLIENT_CAPABILITY, saveClient, useClients } from '@/domain/company/clients'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { draftFor, invoicesNow } from '@/domain/invoices/invoices'
import { statementOf } from '@/domain/invoices/statement'
import { clientFigures } from '@/domain/invoices/billing'
import { useClientMonth } from '@/domain/reports/useClientMonth'
import { viewQuery } from '@/domain/orders/ordersQuery'
import { useOrdersList } from '@/domain/orders/useOrdersList'
import { statusName } from '@/domain/company/statuses'
import { useSession } from '@/domain/auth/SessionProvider'
import { useOrderBook } from '@/domain/orders/orderBook'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { PER_ORDER } from '@/domain/clients/clients.map'
import { ClientInvoices } from './ClientInvoices'
import { Banner } from '@/shared/ui/Banner'
import { daysPastDue } from '@/domain/invoices/aging'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { ClientStatement } from './ClientStatement'
import { ClientOrders } from './ClientOrders'
import { ClientContacts } from './ClientContacts'
import { ClientAliases } from './ClientAliases'
import { ClientIntake } from './ClientIntake'
import { ClientTerms } from './ClientTerms'
import { usePrefixes } from './prefixes'
import { statementMail } from './statementMail'
import { CLIENT_TABS, clientTab, type ClientTab } from './clientTabs'
import { monthOf, ordersCsv } from './clientMonth'

function ClientDetail() {
  const { can, me } = useSession()
  const { clientCode } = useParams({ from: '/clients/$clientCode' })
  const { tab: asked } = useSearch({ from: '/clients/$clientCode' })
  const go = useGo()
  const { confirmRemove, editClient } = useClientEditor()
  const { toast } = useUi()
  const clients = useClients()
  const { payments } = useInvoiceStore()
  const { server, caps } = useBook()
  const orderBook = useOrderBook()
  const writes = useBookWrites()
  const invoiceActions = useInvoiceActions(() => undefined)
  const prefixes = usePrefixes()
  const only = useMemo(() => ({ client: [clientCode] }), [clientCode])
  const recent = useOrdersList(useMemo(() => viewQuery('all', { filters: only, sort: 'received', dir: 'desc', limit: orderBook.server ? 100 : 5000, counts: true }), [only, orderBook.server]), { queue: false, grows: false, filtered: false })
  const sentRecent = useOrdersList(useMemo(() => viewQuery('delivered', { filters: only, sort: 'delivered_at', dir: 'desc', limit: 5000 }), [only]), { queue: false, grows: false, filtered: false, skip: orderBook.server })
  const clock = orderBook.server ? wallNow() : now()
  const exact = useClientMonth(orderBook.server ? clients.find((x) => x.n === clientCode)?.id : undefined, iso(new Date(clock.getFullYear(), clock.getMonth(), 1)), iso(clock))
  const orders = recent.rows
  const ordersAll = recent.counts?.view.all ?? recent.total
  const [fault, setFault] = useState<string | null>(null)
  const pricing = can('pricing')

  const shown: readonly ClientTab[] = server ? CLIENT_TABS.filter((t) => t !== 'Invoices' && t !== 'Statement') : CLIENT_TABS
  const tab = clientTab(asked, shown)
  const setTab = (t: ClientTab) => go({ to: '/clients/$clientCode', params: { clientCode }, search: t === 'Overview' ? {} : { tab: t }, replace: true })

  const c = clients.find((x) => x.n === clientCode)
  if (!c) return <NotFoundRecord what="client" backTo="/clients" backLabel="Clients" />

  const today = now()
  const seed = server ? [] : invoicesNow(clients)
  const fig = server ? null : clientFigures(c, seed)
  const mine = owedFirst(seed.filter((x) => x.cl === c.n), [c])
  const month = monthOf(orders, sentRecent.rows, recent.counts?.view.open ?? 0, today, exact)
  const draft = pricing && fig?.unbilled ? draftFor(c, seed) : null
  const issued = draft?.issued ?? null
  const draftMonth = issued ? monthLabel(issued) : null
  const active = c.active !== false
  const productOf = (code: string) => PRODUCTS.find((p) => p.id === code)?.n ?? code

  const setActive = async (on: boolean) => {
    const refused = server
      ? (bookRefusal('manageClients', 'clients.manage', 'Changing a client') ?? (c.id ? await writes.saveClient(c.id, c.terms === PER_ORDER, on, !on) : 'This client is not on the server yet.'))
      : saveClient(me, { ...c, active: on }, c.n)
    setFault(refused)
    if (refused) return
    toast({ title: on ? `${c.n} is active` : `${c.n} is inactive`, rec: c.n, text: on ? 'New orders are taken again.' : 'It takes no new orders.', action: { label: 'Undo', undo: true, on: () => void setActive(!on) } })
  }

  const statement = !server && pricing && c.e.trim() ? statementMail(c, statementOf(c, seed, payments, today), today) : null


  const lateOnes = mine.filter((x) => x.st === 'overdue' && x.amt > x.paid)
  const oldest = lateOnes.reduce<(typeof lateOnes)[number] | null>((a, x) => (!a || daysPastDue(x, c.terms) > daysPastDue(a, c.terms) ? x : a), null)
  const lateCard =
    pricing && fig?.overdue && oldest ? (
      <Banner
        tone="danger"
        title={`${money(fig.overdue)} is late${lateOnes.length > 1 ? ` across ${lateOnes.length} invoices` : ''}; ${oldest.id} is ${daysPastDue(oldest, c.terms)} days late`}
        action={
          <span className="flex flex-wrap gap-2">
            <Btn size="sm" variant="outline" onClick={() => invoiceActions.send(oldest)}>
              Send again
            </Btn>
            <Btn size="sm" variant="outline" onClick={() => invoiceActions.takePayment(oldest)}>
              Record payment
            </Btn>
          </span>
        }
      />
    ) : null

  const overview = (
    <>
      {lateCard}
      <section aria-labelledby="cl-month">
        <SectionHead id="cl-month">
          This month <span className="text-13 font-normal text-ink2">{month.span} ET</span>
        </SectionHead>
        <Kpis label={`${c.n} this month`}>
          <Kpi title="New orders" value={month.received.toLocaleString()} detail={`in ${month.name}`} onClick={() => setTab('Orders')} hint="This client’s orders" />
          <Kpi title="Delivered" value={month.sent.toLocaleString()} detail={`in ${month.name}`} />
          <Kpi title="Still in progress" value={month.open.toLocaleString()} detail="open now" />
          {fig && pricing ? <Kpi title="Not yet invoiced" value={money(fig.unbilledAmt)} tone={fig.unbilled ? 'warn' : undefined} detail={draft?.why ?? `${fig.unbilled.toLocaleString()} delivered order${fig.unbilled === 1 ? '' : 's'}`} /> : null}
        </Kpis>
      </section>
      <div className="mt-(--stack)">
        <aside className="grid items-stretch gap-(--stack) min-[1081px]:grid-cols-2">
          <Card>
            <CardHead
              title="Main contact"
              actions={
                <Btn size="sm" variant="ghost" onClick={() => setTab('Contacts and notes')}>
                  All contacts
                </Btn>
              }
            />
            <CardBody>
            {c.e || c.p ? (
              <div className="grid justify-items-start gap-1">
                {c.e ? <ReachLink href={`mailto:${c.e}`} icon="mail">{c.e}</ReachLink> : null}
                {c.p ? <ReachLink href={telOf(c.p)} icon="phone" mono>{c.p}</ReachLink> : null}
              </div>
            ) : (
              <p className="tf-muted">{server ? 'Email and phone are not on the server yet.' : 'No email or phone on file. Add them with Edit.'}</p>
            )}
            </CardBody>
          </Card>
          {pricing ? (
            <Card>
              <CardHead title="Money so far" />
              <CardBody>
              {fig ? (
                <KeyValues
                  rows={[
                    ['Invoiced, all time', <span className="font-mono tabular-nums">{money(fig.invoiced)}</span>],
                    ['Paid', <span className="font-mono tabular-nums">{money(fig.paid)}</span>],
                    ['Still owed', <span className="font-mono tabular-nums">{money(fig.outstanding)}</span>],
                    ...(fig.overdue ? ([['Past due', <span className="font-mono tabular-nums text-danger-text">{money(fig.overdue)}</span>]] as [ReactNode, ReactNode][]) : []),
                  ]}
                />
              ) : (
                <p className="tf-muted">What this client has been invoiced and paid is not on the server yet.</p>
              )}
              </CardBody>
            </Card>
          ) : null}
        </aside>
      </div>
    </>
  )

  return (
    <>
      <PageHead
        title={c.n}
        sub={[`Code ${c.dn}`, fig ? `${fig.orders.toLocaleString()} orders all time` : `${ordersAll.toLocaleString()} orders you can open`, `payment terms ${c.terms || 'Net 30'}`, ...(pricing && c.deal ? [`deal value ${money(c.deal)} a year`] : []), ...(active ? [] : ['inactive'])].join(' · ')}
        actions={
          draftMonth ? (
            <Btn onClick={() => go({ to: '/billing/$invoiceId', params: { invoiceId: 'draft' }, search: { client: c.n, m: draftMonth } })}>Draft {draftMonth} invoice</Btn>
          ) : undefined
        }
        more={[
          { label: 'Edit details', onSelect: () => editClient(c.n) },
          ...(statement ? [{ label: 'Email the statement', onSelect: () => window.location.assign(statement) }] : []),
          ...(can('all') && (!orderBook.server || orderBook.caps.create) ? [{ label: 'New order', onSelect: () => go({ to: '/orders/new' }) }] : []),
          {
            label: 'Export orders as CSV',
            onSelect: () => {
              const out = downloadCSV(csvName(c.n), ordersCsv(orders, productOf, (k) => statusName(k)))
              toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} orders${orders.length < ordersAll ? `, the newest ${orders.length} of ${ordersAll}` : ''}` })
            },
          },
          { label: active ? 'Mark inactive, no new orders' : 'Mark active', onSelect: () => void setActive(!active) },
          { label: 'Remove the client', danger: true, refused: server ? 'Removing a client is not on the server yet. Mark it inactive instead.' : null, onSelect: () => confirmRemove(c.n) },
        ]}
      />
      <Fault text={fault} />
      <Tabs tabs={shown.map((t): ClientTab | [ClientTab, number | null] => (t === 'Invoices' ? [t, mine.length] : t === 'Orders' ? [t, ordersAll] : t))} value={tab} onChange={setTab}>
        {tab === 'Overview' ? overview : null}
        {tab === 'Orders' ? <ClientOrders client={c.n} /> : null}
        {tab === 'Invoices' ? <ClientInvoices client={c} invoices={mine} /> : null}
        {tab === 'Statement' ? <ClientStatement client={c} /> : null}
        {tab === 'Rates and turnaround' ? <ClientTerms client={c} prefixes={prefixes[c.n] ?? []} rates={server && caps.viewRates && pricing} /> : null}
        {tab === 'Contacts and notes' ? (
          <>
            <ClientContacts client={c} />
            {server && c.id ? <ClientIntake clientId={c.id} /> : null}
            {server && c.id ? <ClientAliases clientId={c.id} name={c.n} /> : null}
          </>
        ) : null}
      </Tabs>
      {server && tab === 'Overview' ? <Note top={16}>Email, phone, payment terms other than per order, and deal value are not on the server yet.</Note> : null}
    </>
  )
}

export default function Guarded() {
  return (
    <RequireCap cap={CLIENT_CAPABILITY}>
      <ClientDetail />
    </RequireCap>
  )
}
