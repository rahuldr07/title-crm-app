import { PAY_WORDS } from '@/domain/payroll/payWords'
import { useVariant } from '@/shared/lib/appearance'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istDay } from '@/shared/lib/ist'
import { monthName, rupees, warningsText } from '@/domain/payroll/payroll.map'
import { usePayrollRun, usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireRun } from '@/domain/payroll/payroll.api'
import type { ReactNode } from 'react'
import { CheckList, PayFigures, PayrollSteps, PublishBody, RulesLine, RunStatus, type CheckRow } from '@/features/hrms/payroll/PayrollSteps'
import { nowStep, type PayStage } from '@/features/hrms/payroll/runChecklist'
import { FileButtons } from './CostPanel'

export type RunDetail = NonNullable<ReturnType<typeof usePayrollRun>['data']>

function Review({ month, run, d }: { month: string; run: WireRun; d: RunDetail }) {
  const go = useGo()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const name = (id: string) => d.people.find((p) => p.staff_member_id === id)?.name ?? '—'
  const openPerson = (id: string) => () => go({ to: '/people/$personId', params: { personId: id } })
  const rows: CheckRow[] = [
    ...d.checks.map((c) => ({ key: `${c.code}-${c.staff_member_id}`, title: c.name, detail: c.detail, bad: c.blocks_bank_file, fix: { label: 'Open the record', onPress: openPerson(c.staff_member_id) } })),
    ...d.people
      .filter((p) => p.warnings.length)
      .map((p) => ({ key: `warn-${p.staff_member_id}`, title: p.name, detail: warningsText(p.warnings), bad: false, fix: { label: 'See the payslip', onPress: () => go({ to: '/payslips/$personId', params: { personId: p.staff_member_id }, search: { m: run.month } }) } })),
  ]
  const remove = async (id: string) => {
    const out = await writes.unadjust(run.id, id)
    if (refuse(out.error)) toast({ title: 'Adjustment removed', rec: monthName(month) })
  }
  return (
    <>
      <CheckList rows={rows} empty="Every person on the run has a salary, bank details and the numbers statutory returns need." />
      {d.adjustments.length ? (
        <>
          <div className="mt-4">
            <Label>Adjustments on this run</Label>
          </div>
          <List>
            {d.adjustments.map((a) => (
              <ListItem
                wrap
                key={a.id}
                title={`${name(a.staff_member_id)} · ${rupees(a.amount)}`}
                detail={`${a.kind}: ${a.label}`}
                right={
                  run.status === 'draft' ? (
                    <Btn variant="outline" size="sm" busy={busy} aria-label={`Remove ${a.label} for ${name(a.staff_member_id)}`} onClick={() => void remove(a.id)}>
                      Remove
                    </Btn>
                  ) : undefined
                }
              />
            ))}
          </List>
        </>
      ) : null}
      <Fault text={fault} />
      <Note top={10}>Arrears, a one-off deduction or a late claim go in with “Add an adjustment” in the ⋯ menu.</Note>
    </>
  )
}

export function RunPanel({ month, run, d, failed, stage, reviewed, register, action }: { month: string; run: WireRun | undefined; d: RunDetail | undefined; failed: boolean; stage: PayStage; reviewed: boolean; register: () => void; action: ReactNode }) {
  const reference = useVariant() === 'reference'
  if (failed) {
    return (
      <Banner tone="danger" title="This run could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  if (run && !d) return <Note top={12}>Loading {monthName(month)} from the server.</Note>
  const t = d?.totals
  const facts = { month: monthName(month), people: t?.people ?? 0, server: true, ...(run ? { figuredOn: `${fmtDate(dayDate(istDay(new Date(run.created_at))))} IST` } : {}) }
  const status = <RunStatus facts={facts} step={nowStep(stage, reviewed)} line={t ? { text: `${t.people} people on the run`, tone: null } : null} action={action} />
  return (
    <>
      {reference ? null : status}
      {d && t ? (
        <>
          <PayFigures
            items={[
              [reference ? 'Employees on payroll' : 'On the payroll', t.people, d.checks.some((c) => c.blocks_bank_file) ? `${d.checks.filter((c) => c.blocks_bank_file).length} would bounce at the bank` : 'all payable'],
              ['Gross earnings', rupees(t.gross), 'before deductions'],
              ['Deductions', rupees(t.deductions), `PF ${rupees(t.pf_employee)} · TDS ${rupees(t.tds)}`],
              [PAY_WORDS.paid, rupees(t.net), Number(t.reimbursed) ? `incl. ${rupees(t.reimbursed)} claims` : `to ${t.people} bank accounts`],
            ]}
          />
          {reference ? null : <RulesLine />}
        </>
      ) : null}
      {reference ? status : null}
      <PayrollSteps
        facts={facts}
        stage={stage}
        reviewed={reviewed}
        bodies={
          run && d
            ? {
                review: <Review month={month} run={run} d={d} />,
                publish: <PublishBody register={register} />,
                bank: <FileButtons run={run} />,
              }
            : {}
        }
      />
      {reference && d && t ? <RulesLine /> : null}
    </>
  )
}
