import { Assumption, Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { DetailRow } from '@/shared/ui/DetailList'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { downloadText } from '@/shared/lib/csv'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { form138Csv, form138Stem, monthName, rupees } from '@/domain/payroll/payroll.map'
import { usePayrollCost, usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireExport, WireRun } from '@/domain/payroll/payroll.api'
import { fmtDate } from '@/shared/lib/format'
import { dayDate } from '@/shared/lib/ist'
import { blockedBy } from '@/shared/lib/buttonProps'

type Made = { error: string | null; value?: WireExport }

export function FileButtons({ run, quarterly }: { run: WireRun; quarterly?: boolean }) {
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { toast } = useUi()
  const frozen = run.status !== 'draft'
  const gate = payrollRefusal(book, 'A statutory file', 'pay')
  const [fault, refuse] = useRefusal()

  const draw = async (work: () => Promise<Made>) => {
    const out = await work()
    const file = out.value
    if (out.error || !file) return void refuse(out.error ?? 'The file could not be made.')
    refuse(null)
    downloadText(file.filename, file.text)
    toast({ title: 'File saved', rec: file.filename, text: `${file.row_count} rows${file.missing.length ? `; ${file.missing.length} missing a number` : ''}` })
  }

  const quarter = async () => {
    const fy = Number(run.month.slice(0, 4)) - (Number(run.month.slice(5)) < 4 ? 1 : 0)
    const m = Number(run.month.slice(5))
    const qn = m >= 4 && m <= 6 ? 1 : m >= 7 && m <= 9 ? 2 : m >= 10 ? 3 : 4
    const out = await writes.form138(fy, qn)
    const f = out.value
    if (out.error || !f) return void refuse(out.error ?? 'The return could not be made.')
    refuse(null)
    downloadText(`${form138Stem(f)}.csv`, form138Csv(f).map((r) => r.join(',')).join('\r\n'))
    toast({ title: 'Return saved', rec: `${f.form}, ${f.quarter}`, text: `${f.rows.length} people${f.missing_pan.length ? `; ${f.missing_pan.length} without a PAN` : ''}` })
  }

  const files: [string, () => Promise<Made>][] = [
    ['Get the bank file', () => writes.bank(run.id)],
    ['PF ECR', () => writes.ecr(run.id)],
    ['ESI return', () => writes.esi(run.id)],
  ]

  return (
    <>
      <Inline align={false} gap={8} wrap>
        {files.map(([label, make]) => (
          <Btn key={label} variant="outline" size="sm" {...blockedBy(gate, !frozen && 'Approve the run first. Files are drawn from approved payslips.')} busy={busy} onClick={() => void draw(make)}>
            {label}
          </Btn>
        ))}
        {quarterly ? (
          <Btn variant="outline" size="sm" {...blockedBy(gate)} busy={busy} onClick={() => void quarter()}>
            Form 138 (quarter)
          </Btn>
        ) : null}
      </Inline>
      <Fault text={fault} />
      {gate ? <Note top={10}>{gate}</Note> : <Note top={10}>These carry PAN, UAN, ESIC and bank numbers, so each one asks you to confirm it is you and leaves a record of who drew it.</Note>}
    </>
  )
}

export function CostPanel({ run }: { run: WireRun }) {
  const q = usePayrollCost(run.id)

  if (q.isError) {
    return (
      <Banner tone="danger" title="The cost of this month could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const d = q.data
  if (!d) return <Note top={12}>Loading the cost from the server.</Note>

  return (
    <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
      <Card padded>
        <Label>What {monthName(run.month)} costs the company</Label>
        {d.lines.map((l) => (
          <DetailRow key={l.code} label={l.label} value={<b className="font-mono tabular-nums">{rupees(l.amount)}</b>} />
        ))}
        <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-base">
          <b>Cost in all</b>
          <b className="font-mono tabular-nums">{rupees(d.total)}</b>
        </Inline>
        <Note top={12}>Net pay of {rupees(d.net_pay)} is what lands in accounts. The rest is the employer’s own contributions, provisions and reimbursements.</Note>
      </Card>

      <Card padded>
        <Label>To pay the government</Label>
        <List>
          {d.remit.map((r) => (
            <ListItem
              key={r.label}
              title={r.label}
              detail={r.due_on ? `due ${fmtDate(dayDate(r.due_on))}` : 'no due date set'}
              right={<span className="font-mono tabular-nums">{rupees(r.amount)}</span>}
            />
          ))}
        </List>
        <div className="mt-3.5">
          <FileButtons run={run} quarterly />
        </div>
        {run.status === 'draft' ? <Note top={10}>Files are drawn from approved payslips. Approve the run first.</Note> : null}
        <Assumption title="These are the right figures in the right shape, not portal-ready files">
          Each downloads with the columns the corresponding portal asks for. <b>The exact file layouts change, and each portal has its own validator</b> — have whoever files your returns run one through before you rely on it.
        </Assumption>
      </Card>
    </div>
  )
}
