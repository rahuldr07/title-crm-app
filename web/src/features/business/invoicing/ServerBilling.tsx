import { useMemo } from 'react'
import { useSearch } from '@tanstack/react-router'
import { wallNow } from '@/shared/lib/clock'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { blockedBy } from '@/shared/lib/buttonProps'
import { csvName } from '@/shared/lib/csv'
import { iso } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { etWall } from '@/domain/orders/orders.map'
import { invoiceRefusal, useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { useInvoiceData, useInvoiceWrites, useInvoiceWritesPending } from '@/domain/invoices/useInvoicesServer'
import { invoiceName, toCents } from '@/domain/invoices/invoices.map'
import type { WireInvoice } from '@/domain/invoices/invoices.api'
import { useVariant } from '@/shared/lib/appearance'
import { BillingMonth, type BillRow } from './BillingSteps'
import { Held } from '@/shared/ui/Held'
import { billingSteps, billingView, plural, ageRows, serverMonth, serverMonthLabel, serverMonths, viewsFor, type BillingView, type ServerReady } from './billingMonth'
import type { BillingSearch } from './billingSearch'
import { useAgeing, useBillingMonth } from './useInvoiceList'
import { useClients } from '@/domain/company/clients'
import { DraftForm, PayForm } from './ServerInvoiceForms'
import { day, ServerInvoiceList, ServerOwed, ServerUnbilled } from './ServerInvoices'

const READS = { unbilled: 'The unbilled orders', matrix: 'The client by month grid' } as const

export function ServerBilling() {
  const reference = useVariant() === 'reference'
  const { data } = useInvoiceData()
  const book = useInvoiceBook()
  const writes = useInvoiceWrites()
  const pending = useInvoiceWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const search = useSearch({ from: '/billing' })
  const navigate = useGo()
  const [fault, refuse] = useRefusal()
  const grid = search.by === 'month' || search.tab === 'Client × month'
  const today = iso(etWall(wallNow().toISOString()))
  const unbilled = useMemo(() => data?.unbilled ?? [], [data])
  const months = serverMonths(data?.matrix?.months ?? [], unbilled, today.slice(0, 7))
  const month = months.find((m) => m === search.m) ?? months[0] ?? today.slice(0, 7)
  const label = serverMonthLabel(month)
  const view = billingView(search.view ?? search.tab)
  const go = (v: BillingView, m = month, by = false) =>
    navigate({ to: '/billing', search: { ...(v === 'month' ? {} : { view: v }), ...(m === months[0] ? {} : { m }), ...(by ? { by: 'month' } : {}) }, replace: true })
  const setGrid = (on: boolean) => go('invoices', month, on)
  const setSearch = (patch: BillingSearch) => navigate({ to: '/billing', search: Object.fromEntries(Object.entries({ ...search, p: '', ...patch }).filter(([, v]) => v)), replace: true })
  const manage = invoiceRefusal(book, 'manage', 'Invoicing')
  const record = invoiceRefusal(book, 'record', 'Recording a payment')
  const rowsOfMonth = useBillingMonth(month)
  const ageing = useAgeing()
  const d = serverMonth(rowsOfMonth, unbilled, month)
  const now = billingSteps(d.facts).find((s) => s.state === 'now')?.id

  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }
  const open = (i: WireInvoice) => navigate({ to: '/billing/$invoiceId', params: { invoiceId: i.id }, search: { m: i.month ?? month } })
  const pay = (i: WireInvoice) => openModal({ title: `Record a payment on ${invoiceName(i)}`, body: <PayForm invoice={i} onCancel={closeModal} onDone={done} /> })
  const book2 = useClients()
  const clients = useMemo(() => [...new Map([...book2.flatMap((c) => (c.id ? [[c.id, c.n] as const] : [])), ...unbilled.map((i) => [i.client_id, i.client_name] as const)]).entries()], [book2, unbilled])
  const newDraft = () => openModal({ title: 'New invoice for one client', body: <DraftForm clients={clients} clientId={undefined} month={month} orderId={undefined} onCancel={closeModal} onDone={done} /> })

  const draftsOf = (r: ServerReady): { client_id: string; month?: string; order_id?: string }[] => (r.everyOrder ? r.orders.map((o) => ({ client_id: r.clientId, order_id: o.order_id })) : [{ client_id: r.clientId, month }])
  const runAll = async (work: (() => Promise<{ error: string | null }>)[], said: (n: number) => string) => {
    let made = 0
    for (const w of work) {
      const out = await w()
      if (!refuse(out.error)) break
      made++
    }
    if (made) toast({ title: said(made), rec: 'Billing' })
  }
  const draftOne = (clientId: string, m?: string, orderId?: string) =>
    void runAll([() => writes.draft({ client_id: clientId, ...(orderId ? { order_id: orderId } : m ? { month: m } : {}) })], () => 'Draft made')
  const ready = d.ready.filter((r) => !r.unpriced)
  const toDraft = ready.flatMap(draftsOf)
  const bulk =
    now === 'bill' && toDraft.length
      ? { label: `Draft all ${plural(toDraft.length, 'invoice')}`, gate: manage, run: () => runAll(toDraft.map((b) => () => writes.draft(b)), (n) => `${plural(n, 'draft')} made`) }
      : now === 'issue'
        ? { label: 'Issue all drafts', gate: manage, run: () => runAll(d.issue.map((i) => () => writes.issue(i.id)), (n) => `${plural(n, 'invoice')} issued`) }
        : null

  const owing = (i: WireInvoice): BillRow => ({
    key: i.id,
    title: i.client_name,
    detail: (
      <>
        <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={() => open(i)}>{invoiceName(i)}</LinkButton> · {toCents(i.paid) > 0n ? `${usd(i.paid)} paid so far` : `due ${day(i.due_on)} ET`}
        {i.status === 'overdue' ? <> · <Chip kind="d">Late</Chip></> : null}
      </>
    ),
    amount: usd(i.outstanding),
    action: (
      <Btn size="sm" variant="outline" aria-label={`Record payment on ${invoiceName(i)}`} {...blockedBy(record)} onClick={() => pay(i)}>
        Record payment
      </Btn>
    ),
  })

  const rows = {
    bill: ready.map((r) => ({
      key: r.clientId,
      title: r.name,
      detail: `${plural(r.orders.length, 'order')} sent in ${label}${r.everyOrder ? ' · an invoice for every order' : ''}`,
      amount: usd(r.total),
      action: (
        <Btn size="sm" variant="outline" aria-label={`Draft ${r.name}`} {...blockedBy(manage)} busy={pending} onClick={() => void runAll(draftsOf(r).map((b) => () => writes.draft(b)), (n) => (n === 1 ? 'Draft made' : `${plural(n, 'draft')} made`))}>
          Draft
        </Btn>
      ),
    })),
    issue: d.issue.map((i) => ({
      key: i.id,
      title: i.client_name,
      detail: `Draft · ${plural(i.line_count, 'line')}`,
      amount: usd(i.total),
      action: (
        <Btn size="sm" variant="outline" aria-label={`Open ${invoiceName(i)}`} onClick={() => open(i)}>
          Open
        </Btn>
      ),
    })),
    send: [],
    pay: d.pay.map(owing),
    overdue: d.overdue.map(owing),
  }
  const blocked: BillRow[] = d.ready
    .filter((r) => r.unpriced)
    .map((r) => ({
      key: r.clientId,
      title: r.name,
      detail: (
        <>
          <Chip kind="r">Cannot be billed yet</Chip> {plural(r.unpriced, 'order')} with no price
        </>
      ),
      amount: usd(r.total),
      action: (
        <Btn size="sm" variant="outline" aria-label={`Set the price for ${r.name}`} onClick={() => navigate({ to: '/clients/$clientCode', params: { clientCode: r.name }, search: { tab: 'Rates and turnaround' } })}>
          Set the price
        </Btn>
      ),
    }))

  const exportCsv = async () => {
    const out = await writes.csv({})
    if (!refuse(out.error ?? (out.value === undefined ? 'The export could not be read.' : null)) || out.value === undefined) return
    const blob = new Blob([out.value], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = csvName('invoices', wallNow())
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      URL.revokeObjectURL(a.href)
      a.remove()
    }, 0)
    toast({ title: a.download, rec: 'Export', text: plural(Math.max(0, out.value.trim().split('\n').length - 1), 'invoice') })
  }

  const unread = book.unread
  const views = viewsFor(reference)
  const labels = views.map(([, l]) => l)
  const tab = views.find(([v]) => v === view)?.[1] ?? 'This month'

  return (
    <>
      <PageHead
        title="Billing"
        sub={`${label} · work your way down. Each line has one thing to do.`}
        actions={
          <>
            <Select label="Month" className="w-44" value={month} onChange={(m) => go(view, m, view === 'invoices' && grid)} options={months.map((m) => [m, serverMonthLabel(m)] as const)} />
            {bulk ? (
              <Held>
                <Btn key={bulk.label} {...blockedBy(bulk.gate)} busy={pending} onClick={() => void bulk.run()}>
                  {bulk.label}
                </Btn>
              </Held>
            ) : null}
          </>
        }
        more={[
          { label: 'Export invoices as CSV', onSelect: () => void exportCsv() },
          { label: 'New invoice for one client', onSelect: newDraft, refused: manage },
          {
            label: 'Client by month',
            onSelect: () => setGrid(true),
          },
        ]}
        tabs={<Tabs id="billing" tabs={labels} value={tab} onChange={(l) => go(views.find(([, x]) => x === l)?.[0] ?? 'month')} />}
      />
      <Fault text={fault} />
      {unread.length ? (
        <Banner tone="warning" title="Part of billing could not be read">
          {unread.map((s) => READS[s]).join(', ')} did not load, so that part is left out and changes are off where they depend on it. Reload to try again.
        </Banner>
      ) : null}
      {rowsOfMonth.failed && view === 'month' ? (
        <Banner tone="warning" title="This month’s invoices could not be read">
          The figures below are left out of date until they load. Reload to try again.
        </Banner>
      ) : null}
      <TabPanel id="billing" index={labels.indexOf(tab)}>
        {view === 'invoices' ? (
          <ServerInvoiceList matrix={unread.includes('matrix') ? null : (data?.matrix ?? null)} grid={grid} setGrid={setGrid} onOpen={open} search={search} setSearch={setSearch} />
        ) : view === 'unbilled' ? (
          <ServerUnbilled unbilled={unread.includes('unbilled') ? null : unbilled} manage={manage} busy={pending} onDraft={draftOne} />
        ) : view === 'owed' ? (
          ageing.failed ? <Banner tone="danger">{reference ? 'Outstanding payments' : 'Who owes what'} could not be read from the server.</Banner> : <ServerOwed rows={ageRows(ageing.rows ?? [])} today={today} />
        ) : (
          <BillingMonth
            key={month}
            onAll={() => go('invoices')}
            onOwed={() => go('owed')}
            late={toCents(d.figures.late) > 0n ? `${usd(d.figures.late)} late across ${plural(d.facts.overdue, 'invoice')}` : null}
            month={label}
            facts={d.facts}
            rows={rows}
            blocked={blocked}
            figures={[
              { title: 'To bill', value: usd(d.figures.toBill), detail: `${plural(d.figures.toBillOrders, 'order')} not on an invoice` },
              { title: `Invoiced in ${label}`, value: usd(d.figures.invoiced), detail: plural(d.figures.invoices, 'invoice') },
              { title: 'Paid', value: usd(d.figures.paid), detail: 'payments recorded on these invoices' },
              { title: reference ? 'Earlier overdue invoices' : 'Late from earlier', value: usd(d.figures.late), detail: plural(d.facts.overdue, 'invoice'), bad: toCents(d.figures.late) > 0n },
            ]}
          />
        )}
      </TabPanel>
    </>
  )
}
