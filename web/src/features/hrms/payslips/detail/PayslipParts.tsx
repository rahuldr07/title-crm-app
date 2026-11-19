import type { ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { PageHead } from '@/shared/ui/PageHead'
import { Paper, PaperHead } from '@/shared/ui/Paper'

type Line = [label: string, amount: string]

export interface SlipView {
  company: string
  state: string
  net: string
  netWords: string
  facts: [string, string][]
  earnings: Line[]
  gross: string
  lopNote?: string | undefined
  deductions: Line[]
  totalDed: string
  reimbursed: Line[]
  paidTo: string
  paidTotal: string
  employer: Line[]
  ytdLabel: string
  ytd: Line[]
  reasons: { head: string; detail: string }[]
  assumption: [title: string, text: ReactNode]
}

const Amount = ({ children, strong }: { children: string; strong?: boolean }) => (strong ? <b className="font-mono tabular-nums whitespace-nowrap">{children}</b> : <span className="font-mono tabular-nums whitespace-nowrap">{children}</span>)

function Lines({ title, rows, total }: { title: string; rows: Line[]; total?: Line }) {
  return (
    <div className="min-w-0">
      <Label>{title}</Label>
      {rows.map(([label, v], i) => (
        <DetailRow key={`${label}-${i}`} label={label} value={<Amount>{v}</Amount>} />
      ))}
      {total ? <DetailRow label={<b>{total[0]}</b>} value={<Amount strong>{total[1]}</Amount>} last /> : null}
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
    <div className="max-w-215">
      <Paper {...(mark ? { mark } : {})}>
        <PaperHead
          aside={
            <>
              <span className="text-13">Net pay</span>
              <p className="font-mono text-title tabular-nums">{v.net}</p>
            </>
          }
        >
          <h2 className="tf-heading">{v.company}</h2>
          <p className="text-13">{v.state}</p>
        </PaperHead>
        <div className="@container">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 @2xl:grid-cols-3">
            {v.facts.map(([k, val]) => (
              <div key={k} className="min-w-0">
                <dt className="text-13 text-ink2">{k}</dt>
                <dd className="m-0">{val}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="@container">
          <div className="grid gap-(--stack) @xl:grid-cols-2">
            <Lines title="Earnings" rows={v.earnings} total={['Gross earnings', v.gross]} />
            <Lines title="Deductions" rows={v.deductions} total={['Deductions', v.totalDed]} />
          </div>
          {v.lopNote ? <Note top={8}>{v.lopNote}</Note> : null}
        </div>
        <Card outline padded>
          <DetailRow label={<b>Net pay</b>} value={<Amount strong>{v.net}</Amount>} />
          {v.reimbursed.map(([label, amt], i) => (
            <DetailRow key={`${label}-${i}`} label={`Reimbursed on top of salary: ${label}`} value={<Amount>{amt}</Amount>} />
          ))}
          <DetailRow label={<b>{v.paidTo}</b>} value={<Amount strong>{v.paidTotal}</Amount>} last />
          <Note margin={0}>{v.netWords}</Note>
        </Card>
        <div className="@container">
          <div className="grid gap-(--stack) @xl:grid-cols-2">
            <Lines title="Paid by the company on top of your salary" rows={v.employer} />
            <Lines title={v.ytdLabel} rows={v.ytd} />
          </div>
        </div>
        <Card collapsible defaultOpen={false} outline className="print:hidden">
          <CardHead title="How these figures were arrived at" />
          <CardBody>
            <Reasons rows={v.reasons} />
          </CardBody>
        </Card>
        <div className="hidden print:block">
          <Label>How these figures were arrived at</Label>
          <Reasons rows={v.reasons} />
        </div>
        <Assumption title={v.assumption[0]}>{v.assumption[1]}</Assumption>
        <Note size="label" margin={0}>
          Computer-generated. No signature is required.
        </Note>
      </Paper>
    </div>
  )
}

export function PayslipHead({ own, name, month, run, draft, onCsv, children }: { own: boolean; name: string; month: string; run: string; draft: boolean; onCsv: () => void; children?: ReactNode }) {
  const go = useGo()
  return (
    <>
      <PageHead
        parent={own ? { to: '/me/pay', label: 'My pay' } : { to: '/payroll', search: { m: run }, label: 'Payroll' }}
        title={draft ? 'Payslip (draft)' : 'Payslip'}
        sub={`${name} · ${month}`}
        actions={
          <>
            <Btn variant="outline" onClick={onCsv}>
              CSV
            </Btn>
            <Btn onClick={() => window.print()}>Print or save as PDF</Btn>
          </>
        }
      />
      {children ? (
        <Banner
          className="print:hidden"
          tone="warning"
          title="Draft, not final"
          action={
            <Btn size="sm" variant="outline" onClick={() => go({ to: '/payroll', search: { m: run } })}>
              Back to the run
            </Btn>
          }
        >
          {children}
        </Banner>
      ) : null}
    </>
  )
}
