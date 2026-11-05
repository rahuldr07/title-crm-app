import { useState } from 'react'
import { Card } from '@/shared/ui/Card'
import { CellButton, MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Tabs'
import { ISTATUS } from '@/data/business'
import { labelOf } from '@/shared/lib/format'
import { monthInRange, type DateRange } from '@/domain/invoices/invoices'
import type { Client, Invoice } from '@/data/types'
import { cellFor, figure, grandTotal, MEASURES, monthTotal, type Measure } from './invoiceView'

const OWED = { amt: undefined, out: 'text-warning-strong', overdue: 'text-destructive-strong' } as const

export function InvoiceMatrix({
  all,
  months: every,
  clients,
  client,
  month,
  range,
  status,
  setClient,
  setMonth,
  onCell,
}: {
  all: Invoice[]
  months: string[]
  clients: Client[]
  client: string
  month: string
  range: DateRange
  status: string
  setClient: (c: string) => void
  setMonth: (m: string) => void
  onCell: () => void
}) {
  const [measure, setMeasure] = useState<Measure>('amt')
  const months = every.filter((m) => monthInRange(m, range))
  const hidden = every.length - months.length
  const what = MEASURES.find(([k]) => k === measure)?.[1] ?? 'Invoiced'
  return (
    <>
      <div className="mb-2.5 flex flex-wrap items-center gap-3">
        <Seg label="Show" value={measure} onChange={setMeasure} options={MEASURES} />
        {status === 'all' ? null : <span className="text-13">The grid counts {labelOf(ISTATUS, status)[0].toLowerCase()} invoices only, as the status filter above is set.</span>}
      </div>
      <Card>
        <MatrixTable
          label={`${what} amount by client and month, in US dollars`}
          min={920}
          footer={[
            'All clients',
            ...months.map((m) => <span key={m}>{figure(monthTotal(all, m, status, range, measure))}</span>),
            figure(grandTotal(all, status, range, measure)),
          ]}
        >
          <thead>
            <tr>
              <Th>Client · USD</Th>
              {months.map((m) => (
                <Th key={m} num style={month === m ? { background: 'var(--tone-brand-soft)', color: 'var(--primary)' } : undefined}>
                  <CellButton className="min-h-6" title={month === m ? `Show every month` : `Filter to ${m}`} onClick={() => setMonth(month === m ? 'all' : m)}>
                    {m} ▾
                  </CellButton>
                </Th>
              ))}
              <Th num>Total</Th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => {
              const total = months.reduce((a, m) => a + cellFor(all, c.n, m, status, range, measure).amt, 0)
              return (
                <tr key={c.n} style={client === c.n ? { background: 'var(--tone-brand-soft)' } : undefined}>
                  <td className="align-baseline">
                    <CellButton className="min-h-6 font-semibold" onClick={() => setClient(client === c.n ? 'all' : c.n)}>
                      {c.n}
                    </CellButton>
                  </td>
                  {months.map((m) => {
                    const v = cellFor(all, c.n, m, status, range, measure)
                    return (
                      <td className="text-right align-baseline font-mono tabular-nums" key={m}>
                        <CellButton
                          className={`min-h-6 font-mono tabular-nums ${v.amt ? (OWED[measure] ?? '') : ''}`}
                          title={`${c.n}, ${m}: ${v.n} invoice${v.n === 1 ? '' : 's'}`}
                          onClick={() => {
                            setClient(c.n)
                            setMonth(m)
                            onCell()
                          }}
                        >
                          {figure(v.amt)}
                        </CellButton>
                      </td>
                    )
                  })}
                  <td className="text-right align-baseline font-mono font-bold tabular-nums">{figure(total)}</td>
                </tr>
              )
            })}
          </tbody>
        </MatrixTable>
      </Card>
      <Note top={10}>
        {measure === 'amt' ? 'Amounts invoiced' : measure === 'out' ? 'Amounts still owed, in amber where a balance remains' : 'Amounts overdue, in red where a balance is past due'}, in US dollars. The bottom row totals each month, the right column totals each client, and the corner is everything
        {status === 'all' ? '' : ` marked ${labelOf(ISTATUS, status)[0].toLowerCase()}`}
        {range.from || range.to ? ' inside the date range' : ''}. Click a month, a client or a figure to filter to it.
        {hidden ? ` ${hidden} month${hidden === 1 ? '' : 's'} outside the period ${hidden === 1 ? 'is' : 'are'} left out.` : ''}
      </Note>
    </>
  )
}
