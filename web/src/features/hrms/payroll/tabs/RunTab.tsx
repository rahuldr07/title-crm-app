import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Track } from '@/shared/ui/Track'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { deductionParts, nextRunAction, type PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import type { RunRecord } from '@/domain/payroll/payruns'
import { runSteps } from '@/features/hrms/payroll/runSteps'
import type { PayrollTab } from '@/features/hrms/payroll/payrollView'
import { bankProblem } from '@/shared/lib/forms'
import type { Person } from '@/data/types'
import { Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'

export function RunTab({
  month,
  run,
  stateLabel,
  stateNote,
  action,
  advance,
  step,
  totals,
  blockers,
  checks,
  noBank,
  noDoj,
  noCtc,
  setTab,
  openPerson,
  openPayslip,
}: {
  month: string
  run: RunRecord
  stateLabel: string
  stateNote: string
  action: ReturnType<typeof nextRunAction>
  advance: () => void
  step: number
  totals: PayTotals
  blockers: number
  checks: number
  noBank: Person[]
  noDoj: Person[]
  noCtc: Person[]
  setTab: (tab: PayrollTab) => void
  openPerson: (id: string) => void
  openPayslip: (id: string) => void
}) {
  return (
    <>
      <Banner
        tone={run.state === 'paid' ? 'success' : run.state === 'approved' ? 'info' : 'warning'}
        title={`${month} — ${stateLabel}`}
        action={action ? <Btn onClick={advance}>{action[0]}</Btn> : undefined}
      >
        {stateNote}
        {run.by && run.state !== 'draft' ? ` Approved by ${run.by}.` : ''}
      </Banner>

      <Card padded top={16}>
        <Label>The month, step by step</Label>
        <Track label="Steps of the pay run" steps={runSteps(step)} />
      </Card>

      <Kpis style={{ marginTop: 16 }}>
        <Kpi
          title="On the payroll"
          value={totals.list.length}
          tone={blockers ? 'bad' : undefined}
          detail={blockers ? `${blockers} cannot be paid yet` : 'all payable'}
          detailTone={blockers ? 'bad' : undefined}
          onClick={() => setTab('Register')}
        />
        <Kpi
          title="Gross earnings"
          value={inr(totals.gross)}
          detail="before deductions"
          onClick={() => setTab('Register')}
        />
        <Kpi
          title="Deductions"
          value={inr(totals.ded)}
          valueTone="warn"
          detail={deductionParts(totals)
            .map(([k, v]) => `${k} ${inr(v)}`)
            .join(' · ')}
          onClick={() => setTab('Cost and statutory')}
        />
        <Kpi
          title="Net payable"
          value={inr(totals.net)}
          valueTone="ok"
          detail={`to ${totals.list.length} bank accounts`}
          onClick={() => setTab('Register')}
        />
      </Kpis>

      {checks ? (
        <>
          <SectionHead>Check these before approving — {checks}</SectionHead>
          <Card>
            <List bare>
              {noBank.map((p) => (
                <Check
                  key={`bank-${p.id}`}
                  bad
                  title={`${p.n} — ${bankProblem(p.bank)?.toLowerCase() ?? 'bank details'}`}
                  detail="Their payslip is produced but a salary sent to this account would bounce. They are left out of the bank file until it is fixed."
                  action="Add account"
                  onAction={() => openPerson(p.id)}
                />
              ))}
              {noDoj.map((p) => (
                <Check
                  key={`doj-${p.id}`}
                  title={`${p.n} has no joining date`}
                  detail="They are paid a full month even if they joined halfway through it, and gratuity cannot be worked out at all."
                  action="Set date"
                  onAction={() => openPerson(p.id)}
                />
              ))}
              {noCtc.map((p) => (
                <Check
                  key={`ctc-${p.id}`}
                  bad
                  title={`${p.n} has no salary on record`}
                  detail="They are active and assigned work, but there is nothing to pay. They are left out of the run entirely, which is worse than being paid wrong."
                  action="Set salary"
                  onAction={() => openPerson(p.id)}
                />
              ))}
              {totals.lop.map((x) => (
                <Check
                  key={`lop-${x.p.id}`}
                  title={`${x.p.n} — ${x.lopDays} unpaid day${x.lopDays === 1 ? '' : 's'}`}
                  detail={`${inr(x.lopAmt)} withheld from a gross of ${inr(x.st.gross)}. Confirm the days are right before this becomes a payslip.`}
                  action="Payslip"
                  onAction={() => openPayslip(x.p.id)}
                />
              ))}
            </List>
          </Card>
        </>
      ) : (
        <Card padded top={16}>
          <Note margin={0}>
            Nothing to check — every active person has a salary, and nobody has unpaid days this
            month.
          </Note>
        </Card>
      )}
    </>
  )
}

function Check({
  bad,
  title,
  detail,
  action,
  onAction,
}: {
  bad?: boolean
  title: string
  detail: string
  action: string
  onAction: () => void
}) {
  return (
    <ListItem
      wrap
      icon={<span className={`${bad ? 'text-destructive-strong' : 'text-warning-strong'} text-base`}>{bad ? '⚑' : '◷'}</span>}
      title={title}
      detail={detail}
      right={
        <Btn variant="outline" size="sm" onClick={onAction}>
          {action}
        </Btn>
      }
    />
  )
}
