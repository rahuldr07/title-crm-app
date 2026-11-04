import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useParams, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { MailLink } from '@/shared/ui/Anchor'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { DataTable } from '@/shared/ui/DataTable'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useUi } from '@/shared/ui/UiProvider'
import { CLIENT_CAPABILITY, useClients } from '@/domain/company/clients'
import { useClock, useSla } from '@/domain/assignment/turnaround'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { useClientEditor } from '@/shared/editors/useClientEditor'
import { ClientInvoices } from './ClientInvoices'
import { PrefixForm } from './PrefixForm'
import { addPrefix, removePrefix, usePrefixes } from './prefixes'
import { balance, invoicesNow, outstandingOf, unbilledOrders } from '@/domain/invoices/invoices'
import { money, r2 } from '@/shared/lib/format'
import { useSession } from '@/domain/auth/SessionProvider'
import { Inline, Note } from '@/shared/ui/Layout'
import { useBook } from '@/domain/clients/clientBook'
import { ClientRates } from './ClientRates'
import { PRODUCTS } from '@/data/catalog'

const TABS = ['Overview', 'Turnaround', 'Invoices', 'Order prefixes'] as const
const RATES_TAB = 'Rates' as const
type Tab = (typeof TABS)[number] | typeof RATES_TAB

const CLOCK_RUN: Record<string, string> = {
  '247': '24/7 incl. weekends',
  biz: 'Business hours only',
}

function ClientDetail() {
  const { me, can } = useSession()
  const { clientCode } = useParams({ from: '/clients/$clientCode' })
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const notBuilt = useNotBuilt()
  const { editClient } = useClientEditor()
  const clients = useClients()
  useInvoiceStore()
  const sla = useSla()
  const clock = useClock()
  const prefixMap = usePrefixes()
  const [fault, refuse] = useRefusal()
  const { tab: tabParam } = useSearch({ from: '/clients/$clientCode' })
  const { server, caps } = useBook()
  const showRates = server && caps.viewRates && can('pricing')
  const shown: readonly Tab[] = server ? [...TABS.filter((t) => t !== 'Invoices'), ...(showRates ? [RATES_TAB] : [])] : TABS
  const tab: Tab = shown.find((t) => t === tabParam) ?? 'Overview'
  const setTab = (t: Tab) => navigate({ to: '/clients/$clientCode', params: { clientCode }, search: t === 'Overview' ? {} : { tab: t }, replace: true })

  const client = clients.find((c) => c.n === clientCode)

  if (!client) {
    return <NotFoundRecord what="client" backTo="/company" backLabel="Clients" />
  }

  const c = client
  const figures = c.total !== undefined && c.paid !== undefined && c.orders !== undefined
  const total = c.total ?? 0
  const paid = c.paid ?? 0
  const outstanding = r2(total - paid)
  const collected = total ? Math.round((paid / total) * 100) : 0
  const nOrders = c.orders ?? 0
  const seed = server ? [] : invoicesNow()
  const unbilled = unbilledOrders(c, seed)
  const mine = seed.filter((x) => x.cl === c.n).sort((a, b) => +b.issued - +a.issued)
  const theirSla = sla.filter((s) => s.cl === c.n)
  const prefixes = prefixMap[c.n] ?? []

  const openOutstanding = () =>
    openModal({
      title: `${c.n} — ${money(outstandingOf(mine))} outstanding`,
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
              Nothing outstanding — every invoice is paid.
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

  const addPrefixModal = () =>
    openModal({
      title: `Add a prefix for ${c.n}`,
      body: (
        <PrefixForm
          client={c}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast({ title: m, rec: c.n })
          }}
        />
      ),
    })

  const openSla = () => navigate({ to: '/company', search: { tab: 'Turnaround & SLA', sub: 'Client promise' } })

  const overview = (
    <>
      <Kpis>
        <Kpi
          title="Orders"
          value={figures ? nOrders.toLocaleString() : '—'}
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
          valueTone="ok"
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
        {can('pricing') ? (
          <Kpi title="Deal value" value={c.deal ? money(c.deal) : '—'} valueSize="var(--text-3xl)" detail={c.deal ? 'agreed when won' : 'not recorded'} />
        ) : null}
      </Kpis>

      {server ? (
        <Note top={12}>
          Orders, invoiced, paid and outstanding are not on the server yet, so they show a dash here. Email, phone and deal
          value are not either.
        </Note>
      ) : null}

      {unbilled && !server ? (
        <Banner
          tone="warning"
         
          title={`${unbilled.toLocaleString()} orders with no invoice`}
          top={16}
          action={
            <Btn
              variant="outline"
              size="sm"
              onClick={() =>
                notBuilt('The reconciliation report', 'your ledger, to compare against')
              }
            >
              Investigate
            </Btn>
          }
        >
          {nOrders.toLocaleString()} orders, of which {mine.reduce((a, i) => a + i.orders, 0).toLocaleString()} are billed on
          {' '}{mine.length} invoices. Either work
          that never completed, or billing that never happened.
          <div className="mt-1 text-13">Worth reconciling before it becomes a year of drift.</div>
        </Banner>
      ) : null}

      <Card padded top={16}>
        <h2 className="tf-eyebrow mb-2.5">Details</h2>
        <KeyValues
          rows={[
            ['Name', c.n],
            ['Code on orders', <span className="font-mono tabular-nums">{c.dn}</span>],
            [
              'Email',
              c.e ? (
                <MailLink address={c.e} />
              ) : (
                <span>not recorded</span>
              ),
            ],
            ['Phone', c.p ? c.p : <span>not recorded</span>],
            ['Payment terms', c.terms || 'Net 30'],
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
      <Note size="label" margin={0} className="px-4 pb-2">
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
        emptyText={`No SLA set — orders for ${c.n} fall back to the 24h default. Set a turnaround for each product you have promised them.`}
        emptyAction={
          <Btn size="sm" onClick={openSla}>
            Set turnaround
          </Btn>
        }
      />
    </Card>
  )

  const prefixTab = (
    <Card>
      <CardHead
        title={`Order number prefixes that belong to ${c.n}`}
        actions={
          <Btn size="sm" onClick={addPrefixModal}>
            ＋ Add
          </Btn>
        }
      />
      <Fault text={fault} />
      {prefixes.length ? (
        <List bare>
          {prefixes.map((p) => (
            <ListItem
              key={p}
              icon="↳"
              title={<span className="font-mono">{p}…</span>}
              detail={`Incoming mail carrying this prefix resolves to ${c.n}`}
              right={
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!refuse(removePrefix(me, c.n, p))) return
                    toast({
                      title: `${p} removed`,
                      rec: c.n,
                      text: 'Mail with that prefix now needs matching by hand.',
                      action: { label: 'Undo', undo: true, on: () => void refuse(addPrefix(me, c.n, p)) },
                    })
                  }}
                >
                  Remove
                </Btn>
              }
            />
          ))}
        </List>
      ) : (
        <Empty icon="↳" action={<Btn size="sm" onClick={addPrefixModal}>Add one</Btn>}>
          No prefixes — mail for {c.n} has to be matched by hand.
        </Empty>
      )}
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
        {tab === 'Order prefixes' ? prefixTab : null}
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
