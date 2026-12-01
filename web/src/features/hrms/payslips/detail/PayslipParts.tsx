import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { PageHead } from '@/shared/ui/PageHead'
import { Paper, PaperHead } from '@/shared/ui/Paper'
import { PAY_WORDS } from '@/domain/payroll/payWords'

type Line = [label: string, amount: string]

export interface SlipView {
  company: string
  state: string
  afterDed: string
  netWords: string
  facts: [string, string][]
  earnings: Line[]
  gross: string
  lopNote?: string | undefined
  deductions: Line[]
  totalDed: string
  reimbursed: Line[]
  paidTo: string | null
  paidTotal: string
  employer: Line[]
  ytdLabel: string
  ytd: Line[]
  reasons: { head: string; detail: string }[]
  assumption: [title: string, text: ReactNode]
}

const Amount = ({ children, strong }: { children: string; strong?: boolean }) => (strong ? <b className="font-mono tabular-nums whitespace-nowrap">{children}</b> : <span className="font-mono tabular-nums whitespace-nowrap">{children}</span>)

const ROW = 'flex items-baseline justify-between gap-4 px-4 py-2 text-sm print:py-1.5'

function Column({ title, rows, total }: { title: string; rows: Line[]; total: Line }) {
  return (
    <div className="flex min-w-0 flex-col">
      <h3 className="bg-surface2 px-4 py-2 text-13 font-semibold text-ink2">{title}</h3>
      <div className="flex-1 divide-y divide-border">
        {rows.map(([label, v], i) => (
          <div key={`${label}-${i}`} className={ROW}>
            <span className="min-w-0">{label}</span>
            <Amount>{v}</Amount>
          </div>
        ))}
      </div>
      <div className={`${ROW} border-t border-control bg-surface2 font-semibold`}>
        <span>{total[0]}</span>
        <Amount strong>{total[1]}</Amount>
      </div>
    </div>
  )
}

function Small({ title, rows }: { title: string; rows: Line[] }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-1 text-13 font-semibold text-ink2">{title}</h3>
      {rows.map(([label, v], i) => (
        <div key={`${label}-${i}`} className="flex items-baseline justify-between gap-4 py-1 text-13">
          <span className="min-w-0">{label}</span>
          <Amount>{v}</Amount>
        </div>
      ))}
    </div>
  )
}

function Reasons({ rows }: { rows: SlipView['reasons'] }) {
  return (
    <List bare>
      {rows.map((w) => (
        <ListItem key={w.head} title={w.head} detail={w.detail} />
      ))}
    </List>
  )
}

export function PayslipSheet({ v, mark }: { v: SlipView; mark: 'DRAFT' | undefined }) {
  return (
    <div className="max-w-215 print:max-w-none print:[&_.tf-paper]:gap-4 print:[&_.tf-paper]:border-0 print:[&_.tf-paper]:p-0">
      <Paper {...(mark ? { mark } : {})}>
        <PaperHead
          aside={
            <div className="rounded-card bg-accent-soft px-5 py-3 text-right print:border print:border-control">
              <span className="text-13 text-ink2">{PAY_WORDS.paid}</span>
              <p className="font-mono text-title leading-tight tabular-nums">{v.paidTotal}</p>
            </div>
          }
        >
          <h2 className="text-xl font-semibold">{v.company}</h2>
          <p className="mt-1 text-sm text-ink2">{v.state}</p>
        </PaperHead>
        <div className="@container rounded-ctl border border-border px-4 py-3">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 @xl:grid-cols-3 @3xl:grid-cols-4 print:grid-cols-4">
            {v.facts.map(([k, val]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-ink2">{k}</dt>
                <dd className="m-0 text-sm font-medium break-words">{val}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="@container">
          <div className="grid overflow-hidden rounded-ctl border border-control @xl:grid-cols-2 @xl:divide-x @xl:divide-control print:grid-cols-2 print:divide-x print:divide-control">
            <Column title="Earnings" rows={v.earnings} total={['Gross earnings', v.gross]} />
            <Column title="Deductions" rows={v.deductions} total={['Total deductions', v.totalDed]} />
          </div>
          {v.lopNote ? <Note top={8}>{v.lopNote}</Note> : null}
        </div>
        <div className="overflow-hidden rounded-ctl border border-control">
          <div className={ROW}>
            <span>{PAY_WORDS.afterDed}</span>
            <Amount>{v.afterDed}</Amount>
          </div>
          {v.reimbursed.map(([label, amt], i) => (
            <div key={`${label}-${i}`} className={`${ROW} border-t border-border`}>
              <span className="min-w-0">{`${PAY_WORDS.claims}: ${label}`}</span>
              <Amount>{`+${amt}`}</Amount>
            </div>
          ))}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-control bg-accent-soft px-4 py-3">
            <span className="min-w-0">
              <b className="block">{PAY_WORDS.paid}</b>
              <span className="text-13">
                {v.netWords}
                {v.paidTo ? ` · ${v.paidTo}` : ''}
              </span>
            </span>
            <b className="font-mono text-lg tabular-nums whitespace-nowrap">{v.paidTotal}</b>
          </div>
        </div>
        <div className="@container">
          <div className="grid gap-x-8 gap-y-4 @xl:grid-cols-2 print:grid-cols-2">
            <Small title="Paid by the company on top of your salary" rows={v.employer} />
            <Small title={v.ytdLabel} rows={v.ytd} />
          </div>
        </div>
        <Card collapsible defaultOpen={false} outline className="print:hidden">
          <CardHead title="How these figures were arrived at" />
          <CardBody>
            <Reasons rows={v.reasons} />
          </CardBody>
        </Card>
        <div className="print:hidden">
          <Assumption title={v.assumption[0]}>{v.assumption[1]}</Assumption>
        </div>
        <p className="m-0 hidden text-xs text-ink2 print:block">
          <b>{v.assumption[0]}.</b> {v.assumption[1]}
        </p>
        <Note size="label" margin={0}>
          Computer-generated. No signature is required.
        </Note>
      </Paper>
    </div>
  )
}

function savePdf(name: string) {
  const was = document.title
  const back = () => {
    document.title = was
    window.removeEventListener('afterprint', back)
  }
  window.addEventListener('afterprint', back)
  document.title = name
  window.print()
}

export function PayslipHead({ own, name, month, run, note, bank, onCsv }: { own: boolean; name: string; month: string; run: string; note: string | null; bank?: { problem: string; fix?: (() => void) | undefined } | undefined; onCsv: () => void }) {
  const go = useGo()
  return (
    <>
      <div className="print:hidden">
      <PageHead
        parent={own ? { to: '/me/pay', label: 'My pay' } : { to: '/payroll', search: { m: run }, label: 'Payroll' }}
        title={`${name} · ${month}`}
        sub="Payslip"
        actions={
          <>
            <Btn variant="outline" onClick={onCsv}>
              CSV
            </Btn>
            <Btn onClick={() => savePdf(`Payslip ${name} ${month}`)}>Download PDF</Btn>
          </>
        }
      />
      </div>
      {note ? (
        <Banner
          className="print:hidden"
          tone="warning"
          title={note}
          action={
            own ? undefined : (
              <Btn size="sm" variant="outline" onClick={() => go({ to: '/payroll', search: { m: run } })}>
                Back to the run
              </Btn>
            )
          }
        />
      ) : null}
      {bank ? (
        <Banner
          className="print:hidden"
          tone="danger"
          title={`Not in the bank file: ${bank.problem.toLowerCase()}`}
          action={
            bank.fix ? (
              <Btn size="sm" variant="outline" onClick={bank.fix}>
                Fix on {name.split(' ')[0]}’s page
              </Btn>
            ) : undefined
          }
        />
      ) : null}
    </>
  )
}
