import type { ReactNode } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { ReachLink, telOf } from '@/shared/editors/ReachLink'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { RowActions } from '@/shared/ui/RowActions'
import { Tabs } from '@/shared/ui/Tabs'
import { DataTable } from '@/shared/ui/DataTable'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { CLIENT_CAPABILITY, useClients } from '@/domain/company/clients'
import { useClock, useSla } from '@/domain/assignment/turnaround'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { ClientInvoices } from './ClientInvoices'
import { ClientPrefixes } from './ClientPrefixes'
import { usePrefixes } from './prefixes'
import { balance, invoicesNow, outstandingOf } from '@/domain/invoices/invoices'
import { clientFigures } from '@/domain/invoices/billing'
import { money } from '@/shared/lib/format'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { ClientStatement } from './ClientStatement'
import { ClientPrices } from './ClientPrices'
import { useSession } from '@/domain/auth/SessionProvider'
import { Inline, Note } from '@/shared/ui/Layout'
import { useBook } from '@/domain/clients/clientBook'
import { ClientRates } from './ClientRates'
import { PRODUCTS } from '@/data/catalog'

const TABS = ['Overview', 'Turnaround', 'Invoices', 'Statement', 'Prices', 'Order prefixes'] as const
const RATES_TAB = 'Rates' as const
type Tab = (typeof TABS)[number] | typeof RATES_TAB

const CLOCK_RUN: Record<string, string> = {
  '247': '24/7 incl. weekends',
  biz: 'Business hours only',
}

function ClientDetail() {
  const { can } = useSession()
  const { clientCode } = useParams({ from: '/clients/$clientCode' })
  const navigate = useGo()
  const { openModal, closeModal } = useUi()
  const actions = useInvoiceActions(() => undefined)
  const { editClient, confirmRemove } = useClientEditor()
  const clients = useClients()
  useInvoiceStore()
  const sla = useSla()
  const clock = useClock()
  const prefixMap = usePrefixes()
  const { tab: tabParam } = useSearch({ from: '/clients/$clientCode' })
  const { server, caps } = useBook()
  const showRates = server && caps.viewRates && can('pricing')
  const shown: readonly Tab[] = server ? [...TABS.filter((t) => t !== 'Invoices' && t !== 'Statement' && t !== 'Prices'), ...(showRates ? [RATES_TAB] : [])] : TABS
  const tab: Tab = shown.find((t) => t === tabParam) ?? 'Overview'
  const setTab = (t: Tab) => navigate({ to: '/clients/$clientCode', params: { clientCode }, search: t === 'Overview' ? {} : { tab: t }, replace: true })

  const client = clients.find((c) => c.n === clientCode)

  if (!client) {
    return <NotFoundRecord what="client" backTo="/clients" backLabel="Clients" />
  }

  const c = client
  const figures = !server
  const seed = server ? [] : invoicesNow()
  const fig = clientFigures(c, seed)
  const total = fig.invoiced
  const paid = fig.paid
  const outstanding = fig.outstanding
  const collected = total ? Math.round((paid / total) * 100) : 0
  const nOrders = fig.orders
  const unbilled = server ? 0 : fig.unbilled
  const mine = seed.filter((x) => x.cl === c.n).sort((a, b) => +b.issued - +a.issued)
  const theirSla = sla.filter((s) => s.cl === c.n)
  const prefixes = prefixMap[c.n] ?? []

  const openOutstanding = () =>
    openModal({
      title: `${c.n}: ${money(outstandingOf(mine))} outstanding`,
      body: (
        <>
          {mine.some((i) => balance(i) > 0) ? (
            <List>
              {mine
                .filter((i) => balance(i) > 0)
                .map((i) => (
                  <ListItem
                    key={i.id}
                    title={i.m}
                    detail={`invoiced ${money(i.amt)}${
                      i.paid ? `, ${money(i.paid)} paid` : ', nothing paid yet'
                    }`}
                    right={
                      <span className={`font-mono tabular-nums ${i.st === 'overdue' ? 'text-destructive-strong' : ''}`}>
                        {money(balance(i))}
                      </span>
                    }
                  />
                ))}
            </List>
          ) : (
            <Note size="body" margin={0}>
              Nothing outstanding. Every invoice is paid.
            </Note>
          )}
          <Note top={12}>
            Invoices are raised when an order is delivered, so a gap here is either work that never
            completed or billing that never happened.
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn
            variant="outline"
            onClick={() => {
              closeModal()
              setTab('Invoices')
            }}
          >
            Every invoice
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })

  const openSla = () => navigate({ to: '/company', search: { tab: 'Turnaround & SLA', sub: 'Client promise' } })

  const overview = (
    <>
      <div className="mb-4"><Kpis>
        <Kpi
          title="Orders"
          value={figures ? nOrders.toLocaleString() : '—'}
          valueSize="var(--text-3xl)"
          detail={figures ? 'lifetime' : 'not on the server yet'}
          hint="How this client is served"
          onClick={() => setTab('Turnaround')}
        />
        <Kpi
          title="Invoiced"
          value={figures ? money(total) : '—'}
          valueSize="var(--text-3xl)"
          detail={figures ? 'lifetime' : 'not on the server yet'}
          hint="Every invoice"
          onClick={server ? undefined : () => setTab('Invoices')}
        />
        <Kpi
          title="Paid"
          value={figures ? money(paid) : '—'}
          valueSize="var(--text-3xl)"
          detail={figures ? `${collected}% collected` : 'not on the server yet'}
          hint="Every invoice"
          onClick={server ? undefined : () => setTab('Invoices')}
        />
        <Kpi
          title="Outstanding"
          value={figures ? money(outstanding) : '—'}
          valueSize="var(--text-3xl)"
          tone={figures && outstanding > 0 ? 'warn' : undefined}
          detail={!figures ? 'not on the server yet' : outstanding > 0 ? 'still to collect' : 'all paid'}
          hint="What is still owed"
          onClick={server ? undefined : openOutstanding}
        />
        {can('pricing') && c.deal ? <Kpi title="Deal value" value={money(c.deal)} valueSize="var(--text-3xl)" detail="agreed when won" /> : null}
      </Kpis></div>

      {server ? (
        <Note top={12}>
          Orders, invoiced, paid and outstanding are not on the server yet, so they show a dash here. Email, phone and deal
          value are not either.
        </Note>
      ) : null}

      {unbilled ? (
        <Banner
          tone="warning"
          title={`${unbilled.toLocaleString()} delivered order${unbilled === 1 ? '' : 's'} not yet invoiced`}
          top={16}
          action={
            <Btn variant="outline" size="sm" onClick={() => actions.newInvoice(c.n)}>
              New invoice
            </Btn>
          }
        >
          {money(fig.unbilledAmt)} of work sent to {c.n} and on no invoice yet. New invoice drafts it at the price on each order.
        </Banner>
      ) : null}

      <Card top={16}>
        <CardHead title="Details" />
        <CardBody>
        <KeyValues
          rows={[
            ['Name', c.n],
            ['Client code', <span className="font-mono tabular-nums">{c.dn}</span>],
            [
              'Email',
              c.e ? (
                <ReachLink href={`mailto:${c.e}`} icon="mail">{c.e}</ReachLink>
              ) : (
                <span>not recorded</span>
              ),
            ],
            ['Phone', c.p ? <ReachLink href={telOf(c.p)} icon="phone" mono>{c.p}</ReachLink> : <span>not recorded</span>],
            ['Payment terms', c.terms || 'Net 30'],
            ...(can('pricing') ? [['Deal value', c.deal ? <span className="font-mono tabular-nums">{money(c.deal)}</span> : <span>not recorded</span>] satisfies [string, ReactNode]] : []),
            [
              'Status',
              c.active === false ? <Chip kind="n">Inactive</Chip> : <Chip kind="v">Active</Chip>,
            ],
          ]}
        />
        <Inline align={false} gap={9} wrap className="mt-4">
          <Btn variant="outline" onClick={() => setTab('Turnaround')}>
            Set turnaround
          </Btn>
        </Inline>
        </CardBody>
      </Card>
    </>
  )

  const turnaround = (
    <Card>
      <CardHead
        title={`What you’ve promised ${c.n}`}
        actions={
          <Btn size="sm" variant="outline" onClick={openSla}>
            Edit in Turnaround settings →
          </Btn>
        }
      />
      <Note size="label" margin={0} className="px-4 pt-3 pb-2">
        The clock runs {(CLOCK_RUN[clock.run] ?? clock.run).toLowerCase()} for every client. Promises are set under Company › Turnaround &amp; SLA.
      </Note>
      <DataTable
        frame={false}
        noun="products"
        min={360}
        cols={[
          { l: 'Product' },
          { l: 'Turnaround', w: 130, f: 0 },
        ]}
        rows={theirSla.map((s, i) => {
          const name = PRODUCTS.find((p) => p.id === s.pr)?.n
          return {
            id: `${s.pr}-${i}`,
            c: [
              { v: name ? `${name} (${s.pr})` : s.pr, sort: name ?? s.pr },
              { v: `${s.h}h`, mono: true, sort: s.h },
            ],
          }
        })}
        emptyText={`No SLA set. Orders for ${c.n} fall back to the 24h default. Set a turnaround for each product you have promised them.`}
        emptyAction={
          <Btn size="sm" onClick={openSla}>
            Set turnaround
          </Btn>
        }
      />
    </Card>
  )

  return (
    <>
      <PageHead
        parent={{ to: '/clients', label: 'Clients' }}
        title={c.n}
        sub={`Client code ${c.dn} · ${figures ? nOrders.toLocaleString() : '—'} orders · ${c.terms || 'Net 30'}`}
        actions={
          <>
            {c.active === false ? <Chip kind="n">Inactive</Chip> : null}
            <Btn variant="outline" onClick={() => editClient(c.n)}>
              Edit client
            </Btn>
            <RowActions
              name={c.n}
              actions={[
                {
                  label: 'Remove client',
                  danger: true,
                  refused: server ? 'Removing a client is not on the server yet. Mark it inactive instead.' : null,
                  onSelect: () => confirmRemove(c.n),
                },
              ]}
            />
          </>
        }
      />

      <Tabs
        tabs={shown.map((t): Tab | [Tab, number | null] => (t === 'Invoices' ? [t, mine.length] : t === 'Order prefixes' ? [t, prefixes.length] : t === 'Turnaround' ? [t, theirSla.length] : t))}
        value={tab}
        onChange={setTab}
      >
        {tab === 'Overview' ? overview : null}
        {tab === 'Turnaround' ? turnaround : null}
        {tab === 'Invoices' ? <ClientInvoices client={c} invoices={mine} onBilling={() => navigate({ to: '/billing' })} /> : null}
        {tab === 'Statement' ? <ClientStatement client={c} /> : null}
        {tab === 'Prices' ? <ClientPrices client={c} /> : null}
        {tab === 'Order prefixes' ? <ClientPrefixes client={c} prefixes={prefixes} /> : null}
        {tab === RATES_TAB && showRates && c.id ? <ClientRates clientId={c.id} clientName={c.n} /> : null}
      </Tabs>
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
