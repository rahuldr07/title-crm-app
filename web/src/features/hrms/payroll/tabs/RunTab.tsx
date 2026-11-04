import { useState } from 'react'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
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
  fix,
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
  fix: (id: string, field: string) => void
  openPayslip: (id: string) => void
}) {
  const phone = useMediaQuery('(max-width: 639px)')
  const steps = runSteps(step)
  const now = steps[step]
  return (
    <>
      <Banner
        tone={run.state === 'paid' ? 'success' : run.state === 'approved' ? 'info' : 'warning'}
        title={`${month} — ${stateLabel}`}
        action={action ? <Btn onClick={advance}>{action[0]}</Btn> : undefined}
      >
        {stateNote}
        {run.by && (run.state === 'approved' || run.state === 'paid') ? ` Approved by ${run.by}.` : ''}
      </Banner>

      <Card padded top={16}>
        <Label>The month, step by step</Label>
        {phone ? (
          <Note margin={0}>
            <b>
              Step {Math.min(step + 1, steps.length)} of {steps.length} — {now?.label ?? 'Done'}
            </b>
            {now ? ` · ${now.meta}` : ''}
          </Note>
        ) : (
          <Track label="Steps of the pay run" steps={steps} />
        )}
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
          valueSize="var(--text-3xl)"
          detail="before deductions"
          onClick={() => setTab('Register')}
        />
        <Kpi
          title="Deductions"
          value={inr(totals.ded)}
          valueSize="var(--text-3xl)"
          valueTone="warn"
          detail={deductionParts(totals)
            .map(([k, v]) => `${k} ${inr(v)}`)
            .join(' · ')}
          onClick={() => setTab('Cost and statutory')}
        />
        <Kpi
          title="Net payable"
          value={inr(totals.net)}
          valueSize="var(--text-3xl)"
          valueTone="ok"
          detail={noBank.length ? `to ${totals.list.length - noBank.length} of ${totals.list.length} accounts — ${noBank.length} need bank details` : `to ${totals.list.length} bank accounts`}
          onClick={() => setTab('Register')}
        />
      </Kpis>

      {checks ? (
        <>
          <SectionHead>Check these before approving — {checks}</SectionHead>
          <Card>
            <List bare>
              {bankGroups(noBank).map(([problem, people]) => (
                <Group
                  key={`bank-${problem}`}
                  bad
                  people={people}
                  one={(p) => `${p.n} — ${problem.toLowerCase()}`}
                  many={(n) => `${n} people — ${problem.toLowerCase()}`}
                  detail="Their payslip is produced but a salary sent to this account would bounce. They are left out of the bank file until it is fixed."
                  action="Add account"
                  onAction={(id) => fix(id, 'Bank account')}
                />
              ))}
              <Group
                people={noDoj}
                one={(p) => `${p.n} has no joining date`}
                many={(n) => `${n} people have no joining date`}
                detail="They are paid a full month even if they joined halfway through it, and gratuity cannot be worked out at all."
                action="Set date"
                onAction={(id) => fix(id, 'Date of joining')}
              />
              <Group
                bad
                people={noCtc}
                one={(p) => `${p.n} has no salary on record`}
                many={(n) => `${n} people have no salary on record`}
                detail="They are active and assigned work, but there is nothing to pay. They are left out of the run entirely, which is worse than being paid wrong."
                action="Set salary"
                onAction={(id) => fix(id, 'Cost to company')}
              />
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
            Nothing to check.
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

function bankGroups(people: Person[]): [string, Person[]][] {
  const by = new Map<string, Person[]>()
  people.forEach((p) => {
    const k = bankProblem(p.bank) ?? 'Bank details'
    by.set(k, [...(by.get(k) ?? []), p])
  })
  return [...by]
}

function Group({
  bad,
  people,
  one,
  many,
  detail,
  action,
  onAction,
}: {
  bad?: boolean
  people: Person[]
  one: (p: Person) => string
  many: (n: number) => string
  detail: string
  action: string
  onAction: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [first] = people
  if (!first) return null
  if (people.length === 1) return <Check bad={!!bad} title={one(first)} detail={detail} action={action} onAction={() => onAction(first.id)} />
  return (
    <>
      <ListItem
        wrap
        icon={<span className={`${bad ? 'text-destructive-strong' : 'text-warning-strong'} text-base`}>{bad ? '⚑' : '◷'}</span>}
        title={many(people.length)}
        detail={detail}
        right={
          <span className="flex flex-wrap gap-1.5">
            <Btn variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? 'Hide the list' : 'Review the list'}
            </Btn>
            <Btn variant="outline" size="sm" onClick={() => onAction(first.id)}>
              {action} for {first.n.split(' ')[0]}
            </Btn>
          </span>
        }
      />
      {open
        ? people.map((p) => (
            <ListItem
              key={p.id}
              title={<span className="font-normal">{one(p)}</span>}
              right={
                <Btn variant="outline" size="sm" onClick={() => onAction(p.id)}>
                  {action}
                </Btn>
              }
            />
          ))
        : null}
    </>
  )
}
