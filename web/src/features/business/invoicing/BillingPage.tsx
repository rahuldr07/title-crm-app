import { useSearch } from '@tanstack/react-router'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { fmtDate, money, monthLabel, TZ } from '@/shared/lib/format'
import { useClients } from '@/domain/company/clients'
import { useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { balance, draftFor, dueOn, invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { owedFirst } from '@/shared/editors/invoices/owedFirst'
import type { Invoice } from '@/data/types'
import { AllInvoices } from './AllInvoices'
import { Ageing } from './Ageing'
import { useVariant } from '@/shared/lib/appearance'
import { BillingMonth, type BillRow } from './BillingSteps'
import { billingView, plural, seedMonth, seedMonths, viewsFor, type BillingView } from './billingMonth'
import { invoiceCsv } from './invoiceView'
import { ServerBilling } from './ServerBilling'
import { ToBill } from './ToBill'

function Billing() {
  const reference = useVariant() === 'reference'
  const { toast } = useUi()
  const navigate = useGo()
  const search = useSearch({ from: '/billing' })
  const clients = useClients()
  useInvoiceStore()
  const all = invoicesNow(clients)
  const months = seedMonths(all)
  const month = months.find((m) => m === search.m) ?? months[0] ?? ''
  const view = billingView(search.view ?? search.tab)
  const grid = search.by === 'month' || search.tab === 'Client × month'
  const go = (v: BillingView, m = month, by = false) =>
    navigate({ to: '/billing', search: { ...(v === 'month' ? {} : { view: v }), ...(m === months[0] ? {} : { m }), ...(by ? { by: 'month' } : {}) }, replace: true })
  const setGrid = (on: boolean) => go('invoices', month, on)
  const openClient = (name: string, tab?: string) => navigate({ to: '/clients/$clientCode', params: { clientCode: name }, ...(tab ? { search: { tab } } : {}) })
  const actions = useInvoiceActions((name) => openClient(name))
  const draft = (name: string, m = month) => navigate({ to: '/billing/$invoiceId', params: { invoiceId: 'draft' }, search: { client: name, m } })
  const draftWaiting = (name: string) => {
    const c = clients.find((x) => x.n === name)
    const day = c ? draftFor(c, all).issued : null
    draft(name, day ? monthLabel(day) : month)
  }
  const ref = (i: Invoice) => <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={() => actions.open(i)}>{i.id}</LinkButton>
  const terms = (i: Invoice) => clients.find((c) => c.n === i.cl)?.terms ?? ''
  const d = seedMonth(clients, all, month)

  const exportInvoices = () => {
    const out = downloadCSV(csvName('invoices'), invoiceCsv(owedFirst(all, clients)))
    toast({ title: out.name, rec: 'Export', text: plural(out.rows.length - 1, 'invoice') })
  }

  const owing = (i: Invoice): BillRow => ({
    key: i.id,
    title: i.cl,
    detail: (
      <>
        {ref(i)} · {i.paid ? `${money(i.paid)} paid so far` : `sent, due ${fmtDate(dueOn(i, terms(i)))} ${TZ}`}
        {i.st === 'overdue' ? <> · <Chip kind="d">Late</Chip></> : null}
      </>
    ),
    amount: money(balance(i)),
    action: (
      <Btn size="sm" variant="outline" aria-label={`Record payment on ${i.id}`} onClick={() => actions.takePayment(i)}>
        Record payment
      </Btn>
    ),
  })

  const rows: Record<'bill' | 'issue' | 'send' | 'pay' | 'overdue', BillRow[]> = {
    bill: d.ready
      .filter((r) => !r.unpriced)
      .map((r) => ({
        key: r.c.n,
        title: r.c.n,
        detail: `${plural(r.orders, 'order')} sent, not invoiced`,
        amount: money(r.amt),
        action: (
          <Btn size="sm" variant="outline" aria-label={`Draft ${r.c.n}`} onClick={() => draft(r.c.n)}>
            Draft
          </Btn>
        ),
      })),
    issue: [],
    send: d.send.map((i) => ({
      key: i.id,
      title: i.cl,
      detail: (
        <>
          {ref(i)} · due {fmtDate(dueOn(i, terms(i)))} {TZ}
        </>
      ),
      amount: money(i.amt),
      action: (
        <Btn size="sm" variant="outline" aria-label={`Send ${i.id}`} onClick={() => actions.send(i)}>
          Send
        </Btn>
      ),
    })),
    pay: d.pay.map(owing),
    overdue: d.overdue.map(({ i, late }) => ({
      key: i.id,
      title: i.cl,
      detail: (
        <>
          {ref(i)} · <Chip kind="d">{plural(late, 'day')} late</Chip>
        </>
      ),
      amount: money(balance(i)),
      action: (
        <>
          <Btn size="sm" variant="ghost" aria-label={`Send ${i.id} again`} onClick={() => actions.send(i)}>
            Send again
          </Btn>
          <Btn size="sm" variant="outline" aria-label={`Record payment on ${i.id}`} onClick={() => actions.takePayment(i)}>
            Record payment
          </Btn>
        </>
      ),
    })),
  }
  const blocked: BillRow[] = d.ready
    .filter((r) => r.unpriced)
    .map((r) => ({
      key: r.c.n,
      title: r.c.n,
      detail: (
        <>
          <Chip kind="r">Cannot be billed yet</Chip> {plural(r.unpriced, 'order')} with no price
        </>
      ),
      amount: money(r.amt),
      action: (
        <Btn size="sm" variant="outline" aria-label={`Set the price for ${r.c.n}`} onClick={() => openClient(r.c.n, 'Rates and turnaround')}>
          Set the price
        </Btn>
      ),
    }))

  const views = viewsFor(reference)
  const labels = views.map(([, l]) => l)
  const label = views.find(([v]) => v === view)?.[1] ?? 'This month'

  return (
    <>
      <PageHead
        title="Billing"
        sub={`${month} · work your way down. Each line has one thing to do.`}
        actions={<Select label="Month" className="w-44" value={month} onChange={(m) => go(view, m, view === 'invoices' && grid)} options={months.map((m) => [m, m] as const)} />}
        more={[
          { label: 'Export invoices as CSV', onSelect: exportInvoices },
          { label: 'New invoice for one client', onSelect: () => actions.newInvoice('') },
          {
            label: 'Client by month',
            onSelect: () => setGrid(true),
          },
        ]}
        tabs={<Tabs id="billing" tabs={labels} value={label} onChange={(l) => go(views.find(([, x]) => x === l)?.[0] ?? 'month')} />}
      />
      <TabPanel id="billing" index={labels.indexOf(label)}>
        {view === 'month' ? (
          <BillingMonth
            key={month}
            onAll={() => go('invoices')}
            onOwed={() => go('owed')}
            late={d.figures.late > 0 ? `${money(d.figures.late)} late across ${plural(d.overdue.length, 'invoice')}` : null}
            month={month}
            facts={d.facts}
            rows={rows}
            blocked={blocked}
            figures={[
              { title: 'To bill', value: money(d.figures.toBill), detail: `${plural(d.figures.toBillOrders, 'order')} not on an invoice` },
              { title: `Invoiced in ${month}`, value: money(d.figures.invoiced), detail: plural(d.figures.invoices, 'invoice') },
              { title: 'Paid', value: money(d.figures.paid), detail: d.figures.invoiced ? `${Math.round((d.figures.paid / d.figures.invoiced) * 100)}% collected` : 'nothing invoiced yet' },
              { title: reference ? 'Earlier overdue invoices' : 'Late from earlier', value: money(d.figures.late), detail: plural(d.overdue.length, 'invoice'), bad: d.figures.late > 0 },
            ]}
          />
        ) : view === 'invoices' ? (
          <AllInvoices grid={grid} setGrid={setGrid} onClient={(name) => openClient(name)} />
        ) : view === 'unbilled' ? (
          <ToBill all={all} clients={clients} onInvoice={draftWaiting} onClient={(name) => openClient(name)} />
        ) : (
          <Ageing all={all} clients={clients} onClient={(name) => openClient(name, 'Statement')} />
        )}
      </TabPanel>
    </>
  )
}

export default function BillingRoute() {
  const server = useInvoiceBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Billing" needs={['invoices.view']} connected={server} server={<ServerBilling />} seed={<Billing />} />
    </RequireCap>
  )
}
