import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { wallNow } from '@/shared/lib/clock'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { blockedBy } from '@/shared/lib/buttonProps'
import { csvName } from '@/shared/lib/csv'
import { iso } from '@/shared/lib/format'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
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
import { BillingMonth, Held, type BillRow } from './BillingSteps'
import { billingSteps, billingView, plural, serverAgeing, serverMonth, serverMonthLabel, serverMonths, VIEWS, type BillingView, type ServerReady } from './billingSteps'
import { InvoiceDetailModal } from './ServerInvoiceDetail'
import { CreditForm, DraftForm, IssueForm, PayForm, VoidForm } from './ServerInvoiceForms'
import { day, ServerInvoiceList, ServerOwed, ServerUnbilled } from './ServerInvoices'

const READS = { invoices: 'The invoices', unbilled: 'The unbilled orders', matrix: 'The client by month grid' } as const

export function ServerBilling() {
  const { data, loading } = useInvoiceData()
  const book = useInvoiceBook()
  const writes = useInvoiceWrites()
  const pending = useInvoiceWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const search = useSearch({ from: '/billing' })
  const navigate = useGo()
  const [fault, refuse] = useRefusal()
  const [grid, setGrid] = useState(search.tab === 'Client × month')
  const today = iso(etWall(wallNow().toISOString()))
  const invoices = useMemo(() => data?.invoices ?? [], [data])
  const unbilled = useMemo(() => data?.unbilled ?? [], [data])
  const months = serverMonths(invoices, unbilled, today.slice(0, 7))
  const month = months.find((m) => m === search.m) ?? months[0] ?? today.slice(0, 7)
  const label = serverMonthLabel(month)
  const view = billingView(search.view ?? search.tab)
  const go = (v: BillingView, m = month) =>
    navigate({ to: '/billing', search: { ...(v === 'month' ? {} : { view: v }), ...(m === months[0] ? {} : { m }) }, replace: true })
  const manage = invoiceRefusal(book, 'manage', 'Invoicing')
  const record = invoiceRefusal(book, 'record', 'Recording a payment')
  const d = serverMonth(invoices, unbilled, month)
  const now = billingSteps(d.facts).find((s) => s.state === 'now')?.id

  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }
  const open = (i: WireInvoice) =>
    openModal({
      title: invoiceName(i),
      body: <InvoiceDetailModal id={i.id} onClose={closeModal} onPay={() => pay(i)} onCredit={() => credit(i)} onIssue={() => issue(i)} onVoid={() => voidIt(i)} />,
    })
  const issue = (i: WireInvoice) => openModal({ title: `Issue ${invoiceName(i)}`, body: <IssueForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const voidIt = (i: WireInvoice) => openModal({ title: `Void ${invoiceName(i)}`, body: <VoidForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const pay = (i: WireInvoice) => openModal({ title: `Record a payment on ${invoiceName(i)}`, body: <PayForm invoice={i} onCancel={closeModal} onDone={done} /> })
  const credit = (i: WireInvoice) => openModal({ title: `Credit note on ${invoiceName(i)}`, body: <CreditForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const clients = useMemo(() => [...new Map([...invoices, ...unbilled].map((i) => [i.client_id, i.client_name])).entries()], [invoices, unbilled])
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
        {invoiceName(i)} · {toCents(i.paid) > 0n ? `${usd(i.paid)} paid so far` : `due ${day(i.due_on)} ET`}
        {i.status === 'overdue' ? <> · <Chip kind="d">Past due</Chip></> : null}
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
  const views = VIEWS.filter(([v]) => v !== 'owed' || !unread.includes('invoices'))
  const labels = views.map(([, l]) => l)
  const tab = views.find(([v]) => v === view)?.[1] ?? 'This month'

  return (
    <>
      <PageHead
        title="Billing"
        sub={`${label} · work your way down. Each line has one thing to do.`}
        actions={
          <>
            <Select label="Month" className="w-44" value={month} onChange={(m) => go(view, m)} options={months.map((m) => [m, serverMonthLabel(m)] as const)} />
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
          { label: 'Export invoices as CSV', onSelect: () => void exportCsv(), refused: unread.includes('invoices') ? 'The invoice list did not load. Reload to try again.' : null },
          { label: 'New invoice for one client', onSelect: newDraft, refused: manage },
          {
            label: 'Client by month',
            onSelect: () => {
              setGrid(true)
              go('invoices')
            },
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
      <TabPanel id="billing" index={labels.indexOf(tab)}>
        {view === 'invoices' ? (
          <ServerInvoiceList invoices={invoices} loading={loading} matrix={unread.includes('matrix') ? null : (data?.matrix ?? null)} grid={grid} setGrid={setGrid} onOpen={open} />
        ) : view === 'unbilled' ? (
          <ServerUnbilled unbilled={unread.includes('unbilled') ? null : unbilled} manage={manage} busy={pending} onDraft={draftOne} />
        ) : view === 'owed' && tab === 'Who owes what' ? (
          <ServerOwed rows={serverAgeing(invoices, today)} today={today} />
        ) : (
          <BillingMonth
            month={label}
            facts={d.facts}
            rows={rows}
            blocked={blocked}
            figures={[
              { title: 'To bill', value: usd(d.figures.toBill), detail: `${plural(d.figures.toBillOrders, 'order')} not on an invoice` },
              { title: `Invoiced in ${label}`, value: usd(d.figures.invoiced), detail: plural(d.figures.invoices, 'invoice') },
              { title: 'Paid', value: usd(d.figures.paid), detail: 'payments recorded on these invoices' },
              { title: 'Past due from earlier', value: usd(d.figures.late), detail: plural(d.overdue.length, 'invoice'), bad: toCents(d.figures.late) > 0n },
            ]}
          />
        )}
      </TabPanel>
    </>
  )
}
