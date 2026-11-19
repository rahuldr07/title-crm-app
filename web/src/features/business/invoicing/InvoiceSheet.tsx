import type { ReactNode } from 'react'
import { ActivityFeed, type FeedEntry } from '@/shared/ui/ActivityFeed'
import { Banner } from '@/shared/ui/Banner'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { Paper, PaperHead } from '@/shared/ui/Paper'
import { Track, type TrackStep } from '@/shared/ui/Track'
import { invoiceMark, type invoiceNote, type InvoiceState } from './invoiceView'

export interface SheetLine { key: string; name: string; qty: number; unit: string; amount: string }

interface Sheet {
  company: string
  number: string | null
  billTo: string
  period: string
  dates: string
  lines: SheetLine[]
  total: string
  shown: [label: string, value: string]
  terms: string
}

export const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono tabular-nums">{children}</span>

const Fact = ({ term, children }: { term: string; children: ReactNode }) => (
  <div className="min-w-0">
    <dt className="text-13 text-ink2">{term}</dt>
    <dd className="m-0 font-semibold">{children}</dd>
  </div>
)

function InvoiceSheet({ state, sheet: s }: { state: InvoiceState; sheet: Sheet }) {
  const qty = s.lines.reduce((a, l) => a + l.qty, 0)
  const mark = invoiceMark(state)
  return (
    <Paper {...(mark ? { mark } : {})}>
      <PaperHead
        aside={
          <>
            <p className="m-0 text-13 text-ink2">{s.shown[0]}</p>
            <p className="m-0 font-mono text-page font-semibold tabular-nums">{s.shown[1]}</p>
          </>
        }
      >
        <h2 className="m-0 text-lg">{s.company}</h2>
        <p className="m-0 text-13 text-ink2">{s.number ? `Invoice ${s.number}` : 'Invoice · no number until it is issued'}</p>
      </PaperHead>
      <dl className="m-0 grid gap-4 sm:grid-cols-3">
        <Fact term="Bill to">{s.billTo}</Fact>
        <Fact term="For">{s.period}</Fact>
        <Fact term="Issued · due (ET)">{s.dates}</Fact>
      </dl>
      <div className="min-w-0 [&_td]:bg-transparent! [&_th]:bg-transparent! [&>div]:bg-transparent!">
        <MatrixTable label="Invoice lines" min={460} footer={['Total', <span className="font-mono tabular-nums">{qty.toLocaleString()}</span>, '', <span className="font-mono tabular-nums">{s.total}</span>]}>
          <thead>
            <tr>
              <Th>Product</Th>
              <Th num>Orders</Th>
              <Th num>Price</Th>
              <Th num>Amount</Th>
            </tr>
          </thead>
          <tbody>
            {s.lines.map((l) => (
              <tr key={l.key}>
                <td>{l.name}</td>
                <td className="text-right font-mono tabular-nums">{l.qty.toLocaleString()}</td>
                <td className="text-right font-mono tabular-nums">{l.unit}</td>
                <td className="text-right font-mono tabular-nums">{l.amount}</td>
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </div>
      <p className="m-0 text-13 text-ink2">{s.terms}</p>
    </Paper>
  )
}

export function InvoiceBody({ state, track, note, sheet, money, feed }: { state: InvoiceState; track: TrackStep[]; note: ReturnType<typeof invoiceNote>; sheet: Sheet; money: [string, string][]; feed: FeedEntry[] }) {
  return (
    <div className="flex flex-col gap-(--stack)">
      <div className="contents print:hidden">
        <Track label="Where this invoice is" steps={track} />
        {note ? (
          <Banner tone={note.tone} title={note.title} role="status" margin={0}>
            {note.text}
          </Banner>
        ) : null}
      </div>
      <div className="grid items-start gap-(--stack) min-[1080px]:grid-cols-[minmax(0,1fr)_20rem] print:block">
        <InvoiceSheet state={state} sheet={sheet} />
        <div className="flex flex-col gap-(--stack) print:hidden">
          <Card>
            <CardHead title="Money on this invoice" />
            <CardBody>
              <KeyValues rows={money.map(([k, v], i) => [k, <span className={i === money.length - 1 ? 'font-mono font-semibold tabular-nums' : 'font-mono tabular-nums'}>{v}</span>])} />
            </CardBody>
          </Card>
          <Card>
            <CardHead title="What happened" />
            <CardBody>
              <ActivityFeed label="What happened to this invoice" entries={feed} empty="Nothing has happened to it yet." />
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  )
}
