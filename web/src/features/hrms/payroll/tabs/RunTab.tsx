import { deductionParts, type PayTotals } from '@/domain/payroll/payroll'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { inr } from '@/domain/company/money'
import type { ReactNode } from 'react'
import { CheckList, PayFigures, PayrollSteps, PublishBody, RulesLine, RunStatus, type CheckRow } from '@/features/hrms/payroll/PayrollSteps'
import { nowStep, type CopyFacts, type PayStage } from '@/features/hrms/payroll/runChecklist'
import { SeedFiles } from './CostTab'
import { useVariant } from '@/shared/lib/appearance'

export function RunTab({
  facts,
  stage,
  reviewed,
  totals,
  checks,
  noBank,
  bankNote,
  register,
  line,
  action,
}: {
  facts: CopyFacts
  stage: PayStage
  reviewed: boolean
  totals: PayTotals
  checks: CheckRow[]
  noBank: number
  bankNote: string | null
  register: () => void
  line: { text: string; tone: 'bad' | 'warn' | null } | null
  action: ReactNode
}) {
  const reference = useVariant() === 'reference'
  const unpaid = totals.lop.reduce((a, x) => a + x.unpaid, 0)
  const status = <RunStatus facts={facts} step={nowStep(stage, reviewed)} line={line} action={action} />
  return (
    <>
      {reference ? null : status}
      <PayFigures
        items={[
          [reference ? 'Employees on payroll' : 'On the payroll', totals.list.length, bankNote ?? 'all payable'],
          ['Gross earnings', inr(totals.gross), unpaid ? `${unpaid} unpaid day${unpaid === 1 ? '' : 's'} taken off` : 'before deductions'],
          ['Deductions', inr(totals.ded), deductionParts(totals).map(([k]) => k).join(' · ') || 'none this month'],
          [PAY_WORDS.paid, inr(payParts(totals).paid), totals.claims ? `incl. ${inr(totals.claims)} claims` : `to ${totals.list.length - noBank} bank accounts`],
        ]}
      />
      {reference ? status : <RulesLine />}
      <PayrollSteps
        facts={facts}
        stage={stage}
        reviewed={reviewed}
        bodies={{
          review: <CheckList rows={checks} empty="Everyone has a salary, a bank account and a joining date, and nobody has unpaid days." />,
          publish: <PublishBody register={register} />,
          bank: <SeedFiles month={facts.month} totals={totals} bank />,
        }}
      />
      {reference ? <RulesLine /> : null}
    </>
  )
}
