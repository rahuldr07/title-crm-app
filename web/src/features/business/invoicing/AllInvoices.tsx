import { useMemo, useState } from 'react'
import { Seg } from '@/shared/ui/Seg'
import { Btn } from '@/shared/ui/Button'
import { QuickViews } from '@/shared/ui/QuickViews'
import { inBar } from '@/shared/ui/style'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { useClients } from '@/domain/company/clients'
import { isDate, iso, parseIso, TZ } from '@/shared/lib/format'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { EMPTY_RANGE, invoiceMonths, inRange, invoicesNow, normalise, rangeForMonth, rangeMonth, type DateRange } from '@/domain/invoices/invoices'
import type { Invoice } from '@/data/types'
import { InvoiceMatrix } from './InvoiceMatrix'
import { InvoiceTable } from '@/shared/editors/invoices/InvoiceTable'
import { owedFirst } from '@/shared/editors/invoices/owedFirst'
import { useInvoiceActions } from '@/shared/editors/invoices/useInvoiceActions'
import { MEASURES, periodOf, periodOptions, rangeLabelOf, rangeOfPeriod, scopeLabel, statusPills as pillsOf, type Measure } from './invoiceView'
import { InvoicePeek } from '@/shared/editors/invoices/InvoicePeek'
import { filterSummary } from '@/shared/lib/filterSummary'
import { FilterBar } from '@/shared/ui/FilterBar'
import { useVariant } from '@/shared/lib/appearance'

const SHAPES = [
  ['list', 'Each invoice'],
  ['grid', 'Client by month'],
] as const

export function AllInvoices({ grid, setGrid, onClient }: { grid: boolean; setGrid: (on: boolean) => void; onClient: (code: string) => void }) {
  const reference = useVariant() === 'reference'
  const [client, setClient] = useState('all')
  const [range, setRange] = useState<DateRange>(EMPTY_RANGE)
  const [dates, setDates] = useState(false)
  const [status, setStatus] = useState('all')
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [measure, setMeasure] = useState<Measure>('amt')
  const clients = useClients()
  useInvoiceStore()
  const all = invoicesNow(clients)
  const actions = useInvoiceActions(onClient)
  const send = actions.send
  const takePayment = (i: Invoice) =>
    actions.takePayment(i, () => {
      setClient(i.cl)
      setStatus('all')
      setGrid(false)
    })

  const shown = grid ? 'all' : status
  const needle = grid ? '' : q.trim().toLowerCase()
  const filtered = client !== 'all' || !!range.from || !!range.to || shown !== 'all' || !!needle

  const inScope = useMemo(
    () => all.filter((i) => (client === 'all' || i.cl === client) && inRange(i, range)),
    [all, client, range],
  )
  const rows = useMemo(
    () => owedFirst(inScope.filter((i) => (shown === 'all' || i.st === shown) && (!needle || `${i.id} ${i.cl}`.toLowerCase().includes(needle))), clients),
    [inScope, shown, clients, needle],
  )
  const months = invoiceMonths(all)
  const month = rangeMonth(range, months)
  const scope = scopeLabel(client, rangeLabelOf(range, month), shown)

  const clear = () => {
    setClient('all')
    setRange(EMPTY_RANGE)
    setDates(false)
    setStatus('all')
    setQ('')
  }

  const setMonth = (m: string) => {
    setDates(false)
    setRange(rangeForMonth(m))
  }

  const statusPills = pillsOf(needle ? inScope.filter((i) => `${i.id} ${i.cl}`.toLowerCase().includes(needle)) : inScope, status)
  const period = periodOf(range, months, dates)
  const setPeriod = (v: string) => {
    setDates(v === 'custom')
    setRange(rangeOfPeriod(v, range))
  }
  const opened = all.find((i) => i.id === openId) ?? null
  const fromPeek = (run: (i: Invoice) => void) => (i: Invoice) => {
    setOpenId(null)
    run(i)
  }

  const shape = <Seg label="Show invoices as" value={grid ? 'grid' : 'list'} onChange={(v) => setGrid(v === 'grid')} options={SHAPES} />
  const quick = !grid ? (
    <QuickViews
      views={statusPills.map(([key, label, count]) => ({ key, label, count, urgent: key === 'overdue' && !!count }))}
      active={status}
      onPick={setStatus}
    />
  ) : null
  const measureSeg = grid ? <Seg label="Show" value={measure} onChange={setMeasure} options={MEASURES} /> : null

  return (
    <>
    <FilterBar
      label="Invoice filters"
      {...(reference
        ? {
            views: (
              <>
                {shape}
                {quick}
              </>
            ),
          }
        : {})}
      search={grid ? undefined : { label: 'Search invoice number or client', value: q, onChange: setQ }}
      facets={
        <>
          {reference ? null : shape}
          <Combobox
            facet
            label="Client"
            value={client === 'all' ? '' : client}
            onChange={(v) => setClient(v || 'all')}
            options={clients.map((c) => [c.n, c.n] as const)}
          />
          <Select label="Period" className={inBar} value={period} onChange={setPeriod} options={periodOptions(months)} />
          {period === 'custom' ? (
            <>
              <DatePicker
                bar
                label="Invoices issued from"
                id="iv-from"
                zone={TZ}
                className="w-[158px]"
                value={range.from ? parseIso(range.from) : null}
                onChange={(d) => {
                  if (!d || isDate(d)) setRange((r) => normalise({ ...r, from: d && iso(d) }))
                }}
              />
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
            </>
          ) : null}
          {grid ? measureSeg : reference ? null : quick}
        </>
      }
      summary={grid && filtered ? filterSummary(rows.length, all.length, 'invoices', [scope]) : undefined}
      onClear={grid && filtered ? clear : undefined}
    />

    {!grid ? (
      <>
        <InvoiceTable
          rows={rows}
          oneClient={client !== 'all'}
          onPay={takePayment}
          onSend={send}
          onOpen={(i) => setOpenId(i.id)}
          onClient={onClient}
          clients={clients}
          total={all.length}
          onClear={filtered ? clear : undefined}
          emptyText={`No invoices match ${scope}. Clear the filters, or pick another client or month in the grid.`}
          emptyAction={
            <Btn size="sm" variant="outline" onClick={clear}>
              Clear filters
            </Btn>
          }
        />
        <InvoicePeek invoice={opened} clients={clients} onClose={() => setOpenId(null)} onPay={fromPeek(takePayment)} onSend={fromPeek(send)} />
      </>
    ) : (
      <InvoiceMatrix
        all={all}
        months={months}
        clients={clients}
        client={client}
        month={month}
        range={range}
        measure={measure}
        setClient={setClient}
        setMonth={setMonth}
        onCell={() => {
          setStatus('all')
          setGrid(false)
        }}
      />
    )}
    </>
  )
}
