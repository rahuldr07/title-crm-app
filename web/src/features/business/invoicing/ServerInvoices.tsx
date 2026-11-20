import { useMemo } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Combobox } from '@/shared/ui/Combobox'
import { DataTable } from '@/shared/ui/DataTable'
import { FilterBar } from '@/shared/ui/FilterBar'
import { List, ListItem } from '@/shared/ui/List'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Seg } from '@/shared/ui/Seg'
import { usd } from '@/domain/clients/clients.map'
import { blockedBy } from '@/shared/lib/buttonProps'
import { fmtUsDate } from '@/shared/lib/format'
import { usDay } from '@/domain/people/staff.map'
import { AGE_BUCKETS, type AgeBucket } from '@/domain/invoices/aging'
import { STATUS_LABEL, actionsFor, cellOf, groupUnbilled, invoiceName, sumMoney, toCents } from '@/domain/invoices/invoices.map'
import type { InvoiceStatus, WireInvoice, WireMatrix, WireUnbilled } from '@/domain/invoices/invoices.api'
import { invoiceQueryOf, STATUSES, type BillingSearch } from './billingSearch'
import { useInvoiceList } from './useInvoiceList'
import { useClients } from '@/domain/company/clients'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useUrlQuery } from '@/shared/hooks/useUrlQuery'
import { useTablePrefs } from '@/shared/ui/tablePrefs'
import { Note } from '@/shared/ui/Layout'
import { plural, serverMonthLabel, type ServerAgeRow } from './billingMonth'

export const day = (iso: string | null): string => (iso ? fmtUsDate(usDay(iso)) : '—')

const SHAPES = [
  ['list', 'Each invoice'],
  ['grid', 'Client by month'],
] as const

function Grid({ matrix }: { matrix: WireMatrix | null }) {
  if (!matrix) return <Banner tone="danger">The client by month grid could not be read from the server.</Banner>
  if (!matrix.clients.length) return <Card><Empty icon="◔">No invoice has been issued yet, so the grid is empty.</Empty></Card>
  return (
    <Card>
      <MatrixTable label="Invoiced by client and month" min={220 + matrix.months.length * 110} footer={['Everyone', ...matrix.months.map((m) => usd(matrix.month_totals[m] ?? '0.00')), usd(matrix.grand_total)]}>
        <thead>
          <tr>
            <Th>Client</Th>
            {matrix.months.map((m) => (
              <Th key={m} num>
                {serverMonthLabel(m)}
              </Th>
            ))}
            <Th num>Total</Th>
          </tr>
        </thead>
        <tbody>
          {matrix.clients.map((c) => (
            <tr key={c.client_id}>
              <td>
                <b>{c.name}</b>
                <div className="tf-cell-sub">{c.code}</div>
              </td>
              {matrix.months.map((m) => {
                const cell = cellOf(matrix, c.client_id, m)
                return (
                  <td className="text-right font-mono tabular-nums" key={m}>
                    {cell ? (
                      <>
                        {usd(cell.amount)}
                        <div className="tf-cell-sub">{plural(cell.invoices, 'invoice')}</div>
                      </>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                )
              })}
              <td className="text-right font-mono font-semibold tabular-nums bg-surface2">{usd(c.total)}</td>
            </tr>
          ))}
        </tbody>
      </MatrixTable>
    </Card>
  )
}

const COLUMN_PILLS: readonly (InvoiceStatus | 'all')[] = ['all', ...STATUSES]

export function ServerInvoiceList({ matrix, grid, setGrid, onOpen, search, setSearch }: { matrix: WireMatrix | null; grid: boolean; setGrid: (on: boolean) => void; onOpen: (i: WireInvoice) => void; search: BillingSearch; setSearch: (patch: BillingSearch) => void }) {
  const size = useTablePrefs().size ?? 25
  const phone = useMediaQuery('(max-width: 639px)')
  const clients = useClients()
  const query = useMemo(() => invoiceQueryOf(search, size), [search, size])
  const list = useInvoiceList(query, phone)
  const { query: text, setQuery, clear } = useUrlQuery(search.q ?? '', (q) => setSearch({ q }))
  const filtered = query.status !== 'all' || !!query.client || !!query.month || !!query.q
  const clearAll = () => {
    clear()
    setSearch({ st: '', cl: '', mo: '', q: '' })
  }
  const totals = list.totals
  return (
    <>
      <FilterBar
        label="Invoice filters"
        {...(grid ? {} : { search: { label: 'Search invoice number or client', value: text, onChange: setQuery } })}
        facets={
          <>
            <Seg label="Show invoices as" value={grid ? 'grid' : 'list'} onChange={(v) => setGrid(v === 'grid')} options={SHAPES} />
            {grid ? null : (
              <>
                <Combobox facet label="Client" value={query.client} onChange={(cl) => setSearch({ cl })} options={clients.flatMap((c) => (c.id ? [[c.id, c.n] as const] : []))} />
                <Combobox facet label="Month" value={query.month} onChange={(mo) => setSearch({ mo })} options={(matrix?.months ?? []).map((m) => [m, serverMonthLabel(m)] as const)} />
                {COLUMN_PILLS.map((key) => (
                  <Pill key={key} on={query.status === key} count={list.counts?.[key] ?? 0} urgent={key === 'overdue' && (list.counts?.[key] ?? 0) > 0} onClick={() => setSearch({ st: key === 'all' ? '' : key })}>
                    {key === 'all' ? 'All' : STATUS_LABEL[key][0]}
                  </Pill>
                ))}
              </>
            )}
          </>
        }
        onClear={filtered && !grid ? clearAll : undefined}
      />
      {grid ? (
        <Grid matrix={matrix} />
      ) : (
        <DataTable
          noun="invoices"
          mobile="cards"
          min={1100}
          loading={list.loading}
          page={(Number(search.p) || 1) - 1}
          onPage={(i) => setSearch({ p: i ? String(i + 1) : '' })}
          server={{
            matched: list.total,
            sort: { key: query.sort, desc: query.dir === 'desc' },
            onSort: (key, desc) => setSearch({ sort: key ?? '', dir: desc ? 'desc' : '' }),
            more: list.more,
            fetching: list.fetching,
            failed: list.failed,
            onRetry: list.retry,
          }}
          cols={[
            { l: 'Invoice', w: 190, f: 0, card: 'primary', skey: 'number' },
            { l: 'Client', w: 160, f: 1, card: 'secondary', skey: 'client' },
            { l: 'Month', w: 100, f: 0, skey: 'month' },
            { l: 'Issued (ET)', w: 110, f: 0, skey: 'issued' },
            { l: 'Due (ET)', w: 110, f: 0, skey: 'due' },
            { l: 'Total', w: 120, f: 0, num: true, skey: 'total' },
            { l: 'Owed', w: 120, f: 0, num: true, card: 'secondary', skey: 'outstanding' },
            { l: 'Status', w: 110, f: 0, card: 'secondary' },
            { l: '', w: 90, f: 0, pin: 'end' },
          ]}
          {...(totals ? { footer: ['Total issued', null, null, null, null, usd(totals.billed), usd(totals.due), null, null] } : {})}
          rows={list.rows.map((i) => {
            const [label, kind] = STATUS_LABEL[i.status]
            const a = actionsFor(i)
            return {
              id: i.id,
              onClick: () => onOpen(i),
              label: `Open ${invoiceName(i)}`,
              search: `${invoiceName(i)} ${i.client_name} ${i.client_code}`,
              c: [
                { v: invoiceName(i), mono: true, s: plural(i.line_count, 'line') },
                { v: i.client_name, s: i.client_code },
                { v: i.month ? serverMonthLabel(i.month) : '—' },
                { v: day(i.issued_on) },
                { v: day(i.due_on) },
                { v: usd(i.total), mono: true, sort: Number(i.total) },
                { v: <span className={a.pay ? 'text-warning-text' : ''}>{a.pay ? usd(i.outstanding) : '—'}</span>, mono: true, sort: Number(i.outstanding) },
                { v: label, chip: kind },
                {
                  raw: (
                    <Btn
                      size="sm"
                      variant="outline"
                      aria-label={`Open ${invoiceName(i)}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpen(i)
                      }}
                    >
                      Open
                    </Btn>
                  ),
                },
              ],
            }
          })}
          emptyText={list.failed ? 'The invoices could not be read from the server.' : 'No invoices match. Clear the filters, or draft one from Unbilled orders.'}
        />
      )}
    </>
  )
}

export function ServerUnbilled({ unbilled, manage, busy, onDraft }: { unbilled: WireUnbilled[] | null; manage: string | null; busy: boolean; onDraft: (clientId: string, month?: string, orderId?: string) => void }) {
  if (!unbilled) return <Banner tone="danger">The unbilled orders could not be read from the server.</Banner>
  const groups = groupUnbilled(unbilled)
  if (!groups.length) return <Card><Empty good>Every delivered order is on an invoice.</Empty></Card>
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <Card key={g.clientId}>
          <CardHead title={g.name} actions={<span className="text-13">{g.code} · {g.everyOrder ? 'an invoice for every order' : 'one invoice a month'}</span>} />
          <List bare>
            {g.months.flatMap((m) =>
              g.everyOrder
                ? m.orders.map((o) => (
                    <ListItem
                      key={o.order_id}
                      wrap
                      title={o.number}
                      detail={`${serverMonthLabel(m.month)}${o.client_file_number ? ` · ${o.client_file_number}` : ''}`}
                      right={
                        <span className="flex flex-wrap items-center justify-end gap-3">
                          <span className="font-mono tabular-nums">{usd(o.fee)}</span>
                          <Btn size="sm" variant="outline" aria-label={`Draft an invoice for ${o.number}`} {...blockedBy(manage)} busy={busy} onClick={() => onDraft(g.clientId, undefined, o.order_id)}>
                            Draft
                          </Btn>
                        </span>
                      }
                    />
                  ))
                : [
                    <ListItem
                      key={m.month}
                      wrap
                      title={serverMonthLabel(m.month)}
                      detail={plural(m.orders.length, 'order')}
                      right={
                        <span className="flex flex-wrap items-center justify-end gap-3">
                          <span className="font-mono tabular-nums">{usd(m.total)}</span>
                          <Btn size="sm" variant="outline" aria-label={`Draft ${serverMonthLabel(m.month)} for ${g.name}`} {...blockedBy(manage)} busy={busy} onClick={() => onDraft(g.clientId, m.month)}>
                            Draft {serverMonthLabel(m.month)}
                          </Btn>
                        </span>
                      }
                    />,
                  ],
            )}
          </List>
        </Card>
      ))}
    </div>
  )
}

export function ServerOwed({ rows, today }: { rows: ServerAgeRow[]; today: string }) {
  const total = (b: AgeBucket) => sumMoney(rows.map((r) => r.owed[b]))
  const shown = (v: string) => (toCents(v) ? usd(v) : '—')
  return (
    <>
      <DataTable
        noun="clients"
        min={860}
        mobile="cards"
        paged={false}
        cols={[{ l: 'Client', f: 1.2, card: 'primary' }, ...AGE_BUCKETS.map((b) => ({ l: b, num: true as const, card: 'secondary' as const })), { l: 'Still owed', num: true, card: 'secondary' }]}
        rows={rows.map((r) => ({
          id: r.name,
          c: [
            { v: <span className="font-semibold">{r.name}</span>, sort: r.name },
            ...AGE_BUCKETS.map((b, n) => ({ v: shown(r.owed[b]), mono: true, sort: Number(r.owed[b]), tone: n > 0 && toCents(r.owed[b]) ? ('bad' as const) : undefined })),
            { v: usd(r.total), mono: true, sort: Number(r.total) },
          ],
        }))}
        footer={['All clients', ...AGE_BUCKETS.map((b) => shown(total(b))), usd(sumMoney(rows.map((r) => r.total)))]}
        emptyText="Nothing is owed. Every invoice is paid."
      />
      <Note top={10}>Days past due, as of {day(today)} ET.</Note>
    </>
  )
}
