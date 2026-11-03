import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Tabs } from '@/shared/ui/Tabs'
import { Btn, Pill } from '@/shared/ui/Button'
import { Field } from '@/shared/ui/Form'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Card } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useUi } from '@/shared/ui/UiProvider'
import { ISTATUS } from '@/data/business'
import { useClients } from '@/domain/company/clients'
import { fmtDate, isDate, iso, labelOf, money, parseIso, TZ } from '@/shared/lib/format'
import { useGo } from '@/shared/hooks/useGo'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import {
  EMPTY_RANGE,
  invoiceMonths,
  RANGE_PRESETS,
  balance,
  inRange,
  normalise,
  outstandingOf,
  rangeForMonth,
  rangeMonth,
  sameRange,
  sumBy,
  type DateRange,
  invoicesNow,
} from '@/domain/invoices/invoices'
import type { Invoice } from '@/data/types'
import { ServerInvoicing } from './ServerInvoicing'
import { useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { InvoiceMatrix } from './InvoiceMatrix'
import { InvoiceTable } from './InvoiceTable'
import { OutstandingList } from './OutstandingList'
import { PaymentForm } from '@/features/business/invoicing/forms/PaymentForm'
import { InvoiceForm } from '@/features/business/invoicing/forms/InvoiceForm'
import { SendInvoice } from './SendInvoice'
import { rangeLabelOf, scopeLabel, statusPills as pillsOf } from './invoiceView'
import { filterSummary } from '@/shared/lib/filterSummary'
import { FilterBar } from '@/shared/ui/FilterBar'

type Tab = 'Invoices' | 'Client × month'

function Invoicing() {
  const { toast, openModal, closeModal } = useUi()
  const [client, setClient] = useState('all')
  const [range, setRange] = useState<DateRange>(EMPTY_RANGE)
  const [dates, setDates] = useState(false)
  const custom = dates || !RANGE_PRESETS.some(([, preset]) => sameRange(preset, range))
  const [status, setStatus] = useState('all')
  const clients = useClients()
  useInvoiceStore()
  const all = invoicesNow(clients)
  const navigate = useGo()
  const openClient = (code: string) => navigate({ to: '/clients/$clientCode', params: { clientCode: code } })
  const { tab: tabParam } = useSearch({ from: '/billing' })
  const tab: Tab = tabParam === 'Client × month' ? tabParam : 'Invoices'
  const setTab = (t: Tab) => navigate({ to: '/billing', search: t === 'Invoices' ? {} : { tab: t }, replace: true })
  const done = (spec: ToastSpec) => {
    closeModal()
    toast(spec)
  }

  const newInvoice = () =>
    openModal({
      title: 'New invoice',
      body: <InvoiceForm client={client} onCancel={closeModal} onDone={done} />,
    })

  const send = (i: Invoice) =>
    openModal({
      title: `Send ${i.id} to ${i.cl}`,
      body: (
        <SendInvoice
          invoice={i}
          onCancel={closeModal}
          onClient={() => {
            closeModal()
            openClient(i.cl)
          }}
          onDone={done}
        />
      ),
    })

  const takePayment = (i: Invoice) =>
    openModal({
      title: `Record a payment on ${i.id}`,
      body: (
        <PaymentForm
          invoice={i}
          onCancel={closeModal}
          onDone={(spec) =>
            done({ ...spec, action: { label: 'View', quiet: true, on: () => { setClient(i.cl); setStatus('all'); setTab('Invoices') } } })
          }
        />
      ),
    })

  const filtered = client !== 'all' || !!range.from || !!range.to || status !== 'all'

  const inScope = useMemo(
    () => all.filter((i) => (client === 'all' || i.cl === client) && inRange(i, range)),
    [all, client, range],
  )
  const rows = useMemo(
    () => inScope.filter((i) => status === 'all' || i.st === status),
    [inScope, status],
  )
  const months = invoiceMonths(all)
  const month = rangeMonth(range, months)

  const invoiced = sumBy(rows, 'amt')
  const paid = sumBy(rows, 'paid')
  const out = outstandingOf(rows)
  const overdue = rows.filter((i) => i.st === 'overdue')

  const rangeLabel = rangeLabelOf(range, month)

  const scope = scopeLabel(client, rangeLabel, status)

  const clear = () => {
    setClient('all')
    setRange(EMPTY_RANGE)
    setDates(false)
    setStatus('all')
  }

  const setMonth = (m: string) => {
    setDates(false)
    setRange(rangeForMonth(m))
  }

  const exportInvoices = () => {
    const out = downloadCSV(csvName('invoices'), [
      ['Invoice', 'Client', 'Code', 'Month', 'Orders', 'Amount', 'Paid', 'Outstanding', 'Status', 'Issued'],
      ...rows.map((i) => [
        i.id,
        i.cl,
        i.code,
        i.m,
        i.orders,
        i.amt,
        i.paid,
        balance(i),
        labelOf(ISTATUS, i.st)[0],
        fmtDate(i.issued),
      ]),
    ])
    const n = out.rows.length - 1
    toast({ title: out.name, rec: 'Export', text: `${n} invoice${n === 1 ? '' : 's'}` })
  }

  const showOutstanding = () => {
    const owing = inScope.filter((i) => balance(i) > 0)
    openModal({
      title: `Still to collect — ${money(outstandingOf(owing))}`,
      body: <OutstandingList owing={owing} />,
      footer: (
        <>
          <Btn
            variant="outline"
            onClick={() => {
              closeModal()
              setStatus('overdue')
            }}
          >
            Just the overdue ones
          </Btn>
          <Btn onClick={closeModal}>Close</Btn>
        </>
      ),
    })
  }

  const statusPills = pillsOf(inScope)

  return (
    <>
      <PageHead
        title="Invoicing"
        sub="Raised when an order is delivered. Every figure below follows the filters."
        actions={
          <>
            <Combobox
              label="Filter by client"
              style={{ minWidth: 160 }}
              value={client}
              onChange={setClient}
              options={[['all', 'All clients'] as const, ...clients.map((c) => [c.n, c.n] as const)]}
            />
            <Select
              label="Filter by month"
              style={{ minWidth: 150 }}
              value={month}
              onChange={setMonth}
              options={[
                ['all', 'All months'] as const,
                ...months.map((m) => [m, m] as const),
                ...(month === 'custom' ? [['custom', 'Custom range'] as const] : []),
              ]}
            />
            <Btn variant="outline" onClick={exportInvoices}>
              Export
            </Btn>
            <Btn onClick={newInvoice}>New invoice</Btn>
          </>
        }
      />

      <FilterBar
        summary={
          month === 'custom' ? (
            <>
              Custom range — <b>{rangeLabel}</b>. Choosing a month replaces it.
            </>
          ) : undefined
        }
        facets={<>
        {RANGE_PRESETS.map(([label, preset]) => (
          <Pill key={label} on={!dates && sameRange(preset, range)} onClick={() => { setDates(false); setRange(preset) }}>
            {label}
          </Pill>
        ))}
        <Pill on={custom} onClick={() => setDates(true)}>
          Custom
        </Pill>
        {custom ? <>
        <Field
          layout="bare"
          className="text-13 font-semibold"
          label="Issued"
        >
          <DatePicker
            bar
            field
            label="Invoices issued from"
            id="iv-from"
            zone={TZ}
            className="w-[158px]"
            value={range.from ? parseIso(range.from) : null}
            onChange={(d) => {
              if (!d || isDate(d)) setRange((r) => normalise({ ...r, from: d && iso(d) }))
            }}
          />
        </Field>
        <span className="text-13">
          to
        </span>
        <DatePicker
          bar
          label="Invoices issued to"
          id="iv-to"
          zone={TZ}
          className="w-[158px]"
          value={range.to ? parseIso(range.to) : null}
          onChange={(d) => {
            if (!d || isDate(d)) setRange((r) => normalise({ ...r, to: d && iso(d) }))
          }}
        />
        </> : null}
      </>} />

      <FilterBar facets={<>
        {statusPills.map(([key, label, count]) => (
          <Pill
            key={key}
            urgent={key === 'overdue' && !!count}
            on={status === key}
            count={count}
            onClick={() => setStatus(key)}
          >
            {label}
          </Pill>
        ))}
        {filtered ? (
          <>
            <Btn variant="outline" size="sm" onClick={clear}>
              Clear filters
            </Btn>
          </>
        ) : null}
      </>} />

      <Kpis>
        <Kpi
          title="Invoiced"
          value={money(invoiced)}
          detail={`${rows.length} invoice${rows.length === 1 ? '' : 's'} · ${scope}`}
          onClick={() => setStatus('all')}
        />
        <Kpi
          title="Paid"
          value={money(paid)}
          valueTone="ok"
          detail={`${invoiced ? Math.round((paid / invoiced) * 100) : 0}% collected`}
          onClick={() => setStatus('paid')}
        />
        <Kpi
          title="Outstanding"
          value={money(out)}
          tone={out > 0 ? 'warn' : undefined}
          detail={out > 0 ? 'still to collect' : 'all settled'}
          detailTone={out > 0 ? 'warn' : 'ok'}
          onClick={showOutstanding}
        />
        <Kpi
          title="Overdue"
          value={money(outstandingOf(overdue))}
          tone={overdue.length ? 'bad' : undefined}
          detail={`${overdue.length} invoice${overdue.length === 1 ? '' : 's'}`}
          detailTone={overdue.length ? 'bad' : 'ok'}
          onClick={() => setStatus('overdue')}
        />
      </Kpis>

      <Tabs tabs={['Invoices', 'Client × month']} value={tab} onChange={setTab}>
        {tab === 'Invoices' ? (
          <>
      <SectionHead>{filtered ? `Invoices — ${scope}` : 'All invoices'}</SectionHead>
      <FilterBar summary={filterSummary(rows.length, all.length, 'invoices', filtered ? [scope] : [])} onClear={filtered ? clear : undefined} />
      <InvoiceTable
        rows={rows}
        scope={scope}
        onPay={takePayment}
        onSend={send}
        onClear={clear}
        onClient={openClient}
        clients={clients}
      />

      {rows.length ? (
        <Card padded top={14} className="flex gap-4 flex-wrap items-center">
          <span className="text-13">
            Total for {scope}
          </span>
          <b className="font-mono tabular-nums text-lg">
            {money(invoiced)}
          </b>
          <span>·</span>
          <span className="font-mono tabular-nums text-success-strong">{money(paid)} paid</span>
          <span>·</span>
          <span className={`font-mono tabular-nums ${out > 0 ? 'text-warning-strong' : ''}`}>{money(out)} outstanding</span>
          <Btn variant="outline" size="sm" className="ml-auto" onClick={exportInvoices}>
            Export selection
          </Btn>
        </Card>
      ) : null}
          </>
        ) : (
          <>
      <Note bottom={10}>Click any figure to filter to it.</Note>
      <InvoiceMatrix
        all={all}
        months={months}
        clients={clients}
        client={client}
        month={month}
        range={range}
        status={status}
        setClient={setClient}
        setMonth={setMonth}
        onCell={() => setTab('Invoices')}
      />

          </>
        )}
      </Tabs>
    </>
  )
}

export default function InvoicingRoute() {
  const server = useInvoiceBook().server
  return (
    <RequireCap cap="pricing">
      <ServerScreen title="Invoicing" needs={['invoices.view']} connected={server} server={<ServerInvoicing />} seed={<Invoicing />} />
    </RequireCap>
  )
}
