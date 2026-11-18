import { wallNow } from '@/shared/lib/clock'
import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Combobox } from '@/shared/ui/Combobox'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { usd } from '@/domain/clients/clients.map'
import { csvName } from '@/shared/lib/csv'
import { fmtUsDate } from '@/shared/lib/format'
import { usDay } from '@/domain/people/staff.map'
import { invoiceRefusal, useInvoiceBook } from '@/domain/invoices/invoiceBook'
import { useInvoiceData, useInvoiceWrites, useInvoiceWritesPending } from '@/domain/invoices/useInvoicesServer'
import { NO_FILTER, STATUS_LABEL, actionsFor, cellOf, filterInvoices, groupUnbilled, invoiceName, queryFor, statusCounts, totalsOf, type InvoiceFilter } from '@/domain/invoices/invoices.map'
import type { WireInvoice } from '@/domain/invoices/invoices.api'
import { InvoiceDetailModal } from './ServerInvoiceDetail'
import { CreditForm, DraftForm, IssueForm, PayForm, VoidForm } from './ServerInvoiceForms'
import { blockedBy } from '@/shared/lib/buttonProps'
import { FilterBar } from '@/shared/ui/FilterBar'

const TABS = ['Invoices', 'Unbilled', 'Client × month'] as const
type Tab = (typeof TABS)[number]

const day = (iso: string | null): string => (iso ? fmtUsDate(usDay(iso)) : '—')

export function ServerInvoicing() {
  const { data, loading } = useInvoiceData()
  const book = useInvoiceBook()
  const writes = useInvoiceWrites()
  const pending = useInvoiceWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const { tab: tabParam } = useSearch({ from: '/billing' })
  const navigate = useGo()
  const tab: Tab = TABS.find((t) => t === tabParam) ?? 'Invoices'
  const setTab = (t: Tab) => navigate({ to: '/billing', search: t === 'Invoices' ? {} : { tab: t }, replace: true })
  const [filter, setFilter] = useState<InvoiceFilter>(NO_FILTER)

  const invoices = useMemo(() => data?.invoices ?? [], [data])
  const rows = useMemo(() => filterInvoices(invoices, filter), [invoices, filter])
  const totals = totalsOf(rows)
  const clients = useMemo(() => [...new Map(invoices.map((i) => [i.client_id, i.client_name])).entries()], [invoices])
  const months = useMemo(() => [...new Set(invoices.flatMap((i) => (i.month ? [i.month] : [])))].sort().reverse(), [invoices])
  const manage = invoiceRefusal(book, 'manage', 'Invoicing')
  const [fault, refuse] = useRefusal()
  const done = (spec: ToastSpec) => {
    closeModal()
    toast(book.caps.priced ? spec : { ...spec, text: '' })
  }
  const open = (i: WireInvoice) =>
    openModal({
      title: invoiceName(i),
      body: <InvoiceDetailModal id={i.id} onClose={closeModal} onPay={() => pay(i)} onCredit={() => credit(i)} onIssue={() => issue(i)} onVoid={() => voidIt(i)} />,
    })
  const issue = (i: WireInvoice) => openModal({ title: `Issue ${invoiceName(i)}`, body: <IssueForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const voidIt = (i: WireInvoice) => openModal({ title: `Void ${invoiceName(i)}`, body: <VoidForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const pay = (i: WireInvoice) => openModal({ title: `Record a payment on ${invoiceName(i)}`, body: <PayForm invoice={i} onCancel={() => open(i)} onDone={(spec) => done({ ...spec, action: { label: 'View', quiet: true, on: () => open(i) } })} /> })
  const credit = (i: WireInvoice) => openModal({ title: `Credit note on ${invoiceName(i)}`, body: <CreditForm invoice={i} onCancel={() => open(i)} onDone={done} /> })
  const newDraft = (clientId?: string, month?: string, orderId?: string) =>
    openModal({ title: 'New draft invoice', body: <DraftForm clients={clients} clientId={clientId} month={month} orderId={orderId} onCancel={closeModal} onDone={done} /> })

  const exportCsv = async () => {
    const out = await writes.csv(queryFor(filter))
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
    const n = Math.max(0, out.value.trim().split('\n').length - 1)
    toast({ title: a.download, rec: 'Export', text: `${n} invoice${n === 1 ? '' : 's'}` })
  }

  const unread = book.unread
  const groups = groupUnbilled(data?.unbilled ?? [])

  return (
    <>
      <PageHead
        band
        title="Invoicing"
        actions={
          <>
            <Btn variant="outline" onClick={() => void exportCsv()} busy={pending} disabled={unread.includes('invoices')} why="The invoice list did not load. Reload to try again.">
              Export CSV
            </Btn>
            <Btn onClick={() => newDraft()} {...blockedBy(manage)} busy={pending}>
              New draft
            </Btn>
          </>
        }
        figures={
          <Kpis strip>
            <Kpi title="Invoiced" value={usd(totals.invoiced)} detail={`${rows.filter((i) => i.status !== 'draft' && i.status !== 'void').length} issued invoices`} />
            <Kpi title="Paid" value={usd(totals.paid)} valueTone="ok" detail="payments recorded" />
            <Kpi title="Outstanding" value={usd(totals.outstanding)} tone={totals.outstanding !== '0.00' ? 'warn' : undefined} detail="still to collect, after credit notes" />
            <Kpi title="Overdue" value={usd(totals.overdue)} tone={totals.overdue !== '0.00' ? 'bad' : undefined} detail="past terms" />
          </Kpis>
        }
        tabs={<Tabs id="invoicing" tabs={[...TABS]} value={tab} onChange={setTab} />}
      />
      <Fault text={fault} />
      {unread.length ? (
        <Banner tone="warning" title="Part of the billing book could not be read">
          {unread.map((s) => (s === 'invoices' ? 'The invoices' : s === 'unbilled' ? 'The unbilled orders' : 'The client × month grid')).join(', ')} did not load, so that part is left out and changes are off where they depend on it. Reload to try again.
        </Banner>
      ) : null}
      {manage && !unread.length ? (
        <Banner tone="info">
          {manage}
        </Banner>
      ) : null}

      <TabPanel id="invoicing" index={TABS.indexOf(tab)}>
        {tab === 'Invoices' ? (
          <>
            <FilterBar facets={<>
              <Combobox
                label="Filter by client"
                style={{ minWidth: 170 }}
                value={filter.client}
                onChange={(client) => setFilter((f) => ({ ...f, client }))}
                options={[['all', 'All clients'] as const, ...clients.map(([id, name]) => [id, name] as const)]}
              />
              <Combobox
                label="Filter by month"
                style={{ minWidth: 140 }}
                value={filter.month}
                onChange={(month) => setFilter((f) => ({ ...f, month }))}
                options={[['all', 'All months'] as const, ...months.map((m) => [m, m] as const)]}
              />
              {statusCounts(invoices).map(([key, count]) => (
                <Pill key={key} on={filter.status === key} count={count} urgent={key === 'overdue' && count > 0} onClick={() => setFilter((f) => ({ ...f, status: key }))}>
                  {key === 'all' ? 'All' : STATUS_LABEL[key][0]}
                </Pill>
              ))}
              {filter !== NO_FILTER && (filter.client !== 'all' || filter.month !== 'all' || filter.status !== 'all') ? (
                <>
                  <Btn variant="outline" size="sm" onClick={() => setFilter(NO_FILTER)}>
                    Clear filters
                  </Btn>
                </>
              ) : null}
            </>} />
            {loading ? (
              <Card padded>Loading the invoices.</Card>
            ) : (
              <DataTable
                noun="invoices"
                mobile="cards"
                min={1100}
                cols={[
                  { l: 'Invoice', w: 190, f: 0, card: 'primary' },
                  { l: 'Client', w: 160, f: 1, card: 'secondary' },
                  { l: 'Month', w: 100, f: 0 },
                  { l: 'Issued', w: 110, f: 0 },
                  { l: 'Due', w: 110, f: 0 },
                  { l: 'Total', w: 120, f: 0, num: true },
                  { l: 'Outstanding', w: 120, f: 0, num: true, card: 'secondary' },
                  { l: 'Status', w: 110, f: 0, card: 'secondary' },
                  { l: '', w: 90, f: 0, pin: 'end' },
                ]}
                rows={rows.map((i) => {
                  const [label, kind] = STATUS_LABEL[i.status]
                  const a = actionsFor(i)
                  return {
                    id: i.id,
                    onClick: () => open(i),
                    label: `Open ${invoiceName(i)}`,
                    ...(i.status === 'overdue' ? { className: 'is-late' } : {}),
                    search: `${invoiceName(i)} ${i.client_name} ${i.client_code}`,
                    c: [
                      { v: invoiceName(i), mono: true, s: `${i.line_count} line${i.line_count === 1 ? '' : 's'}` },
                      { v: i.client_name, s: i.client_code },
                      { v: i.month ?? '—', mono: true },
                      { v: day(i.issued_on), mono: true },
                      { v: day(i.due_on), mono: true },
                      { v: usd(i.total), mono: true, sort: Number(i.total) },
                      { v: <span className={a.pay ? 'text-warning-strong' : ''}>{a.pay ? usd(i.outstanding) : '—'}</span>, mono: true, sort: Number(i.outstanding) },
                      { v: label, chip: kind },
                      {
                        raw: (
                          <Btn size="sm" variant="outline" aria-label={`Open ${invoiceName(i)}`} onClick={(e) => { e.stopPropagation(); open(i) }}>
                            Open
                          </Btn>
                        ),
                      },
                    ],
                  }
                })}
                emptyText="No invoices match. Clear the filters, or start a draft from the Unbilled tab."
              />
            )}
          </>
        ) : null}

        {tab === 'Unbilled' ? (
          unread.includes('unbilled') ? (
            <Banner tone="danger">
              The unbilled orders could not be read from the server.
            </Banner>
          ) : groups.length ? (
            groups.map((g) => (
              <Card key={g.clientId} top={14}>
                <CardHead title={g.name} actions={<span className="text-13">{g.code} · {g.everyOrder ? 'an invoice for every order' : 'one invoice a month'}</span>} />
                {g.months.map((m) => (
                  <div className="p-3" key={m.month}>
                    <div className="flex flex-wrap items-center gap-3">
                      <b>{m.month}</b>
                      <span className="text-13">
                        {m.orders.length} order{m.orders.length === 1 ? '' : 's'} · <span className="font-mono tabular-nums">{usd(m.total)}</span>
                      </span>
                      {!g.everyOrder ? (
                        <Btn size="sm" className="ml-auto" {...blockedBy(manage)} busy={pending} onClick={() => newDraft(g.clientId, m.month)}>
                          Draft {m.month}
                        </Btn>
                      ) : null}
                    </div>
                    <ul className="m-0 mt-2 list-none p-0">
                      {m.orders.map((o) => (
                        <li className="flex flex-wrap items-center gap-3 py-1 text-13" key={o.order_id}>
                          <span className="font-mono">{o.number}</span>
                          <span>{o.client_file_number ?? ''}</span>
                          <span className="ml-auto font-mono tabular-nums">{usd(o.fee)}</span>
                          {g.everyOrder ? (
                            <Btn size="sm" variant="outline" {...blockedBy(manage)} busy={pending} onClick={() => newDraft(g.clientId, undefined, o.order_id)}>
                              Invoice this order
                            </Btn>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </Card>
            ))
          ) : (
            <Card>
              <Empty icon="✓">Every delivered order is on an invoice.</Empty>
            </Card>
          )
        ) : null}

        {tab === 'Client × month' ? (
          unread.includes('matrix') || !data?.matrix ? (
            <Banner tone="danger">
              The client × month grid could not be read from the server.
            </Banner>
          ) : data.matrix.clients.length ? (
            <Card>
              <MatrixTable
                  label="Invoiced by client and month"
                  min={220 + data.matrix.months.length * 110}
                  footer={[
                    'Everyone',
                    ...data.matrix.months.map((m) => usd(data.matrix!.month_totals[m] ?? '0.00')),
                    usd(data.matrix.grand_total),
                  ]}
                >
                <thead>
                  <tr>
                    <Th>Client</Th>
                    {data.matrix.months.map((m) => (
                      <Th key={m} num>
                        {m}
                      </Th>
                    ))}
                    <Th num>Total</Th>
                  </tr>
                </thead>
                <tbody>
                  {data.matrix.clients.map((c) => (
                    <tr key={c.client_id}>
                      <td>
                        <b>{c.name}</b>
                        <div className="tf-cell-sub">{c.code}</div>
                      </td>
                      {data.matrix!.months.map((m) => {
                        const cell = cellOf(data.matrix!, c.client_id, m)
                        return (
                          <td className="text-right font-mono tabular-nums" key={m}>
                            {cell ? (
                              <>
                                {usd(cell.amount)}
                                <div className="tf-cell-sub">{cell.invoices} invoice{cell.invoices === 1 ? '' : 's'}</div>
                              </>
                            ) : (
                              <span>—</span>
                            )}
                          </td>
                        )
                      })}
                      <td className="text-right font-mono font-bold tabular-nums bg-muted">{usd(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </MatrixTable>
            </Card>
          ) : (
            <Card>
              <Empty icon="◔">No invoice has been issued yet, so the grid is empty.</Empty>
            </Card>
          )
        ) : null}
      </TabPanel>
      <Note top={12}>
        Once issued, only payments and credit notes change an invoice. <Chip kind="n">server</Chip>
      </Note>
    </>
  )
}

