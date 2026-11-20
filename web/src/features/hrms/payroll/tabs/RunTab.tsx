import { deductionParts, PAY_WORDS, payParts, type PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { CheckList, PayFigures, PayrollSteps, PublishBody, RulesLine, type CheckRow } from '@/features/hrms/payroll/PayrollSteps'
import type { CopyFacts, PayStage } from '@/features/hrms/payroll/runChecklist'
import { SeedFiles } from './CostTab'

export function RunTab({
  facts,
  stage,
  reviewed,
  totals,
  checks,
  noBank,
  bankNote,
  register,
}: {
  facts: CopyFacts
  stage: PayStage
  reviewed: boolean
  totals: PayTotals
  checks: CheckRow[]
  noBank: number
  bankNote: string | null
  register: () => void
}) {
  const unpaid = totals.lop.reduce((a, x) => a + x.unpaid, 0)
  return (
    <>
      <PayFigures
        items={[
          ['On the payroll', totals.list.length, bankNote ?? 'all payable'],
          ['Gross earnings', inr(totals.gross), unpaid ? `${unpaid} unpaid day${unpaid === 1 ? '' : 's'} taken off` : 'before deductions'],
          ['Deductions', inr(totals.ded), deductionParts(totals).map(([k]) => k).join(' · ') || 'none this month'],
          [PAY_WORDS.paid, inr(payParts(totals).paid), totals.claims ? `incl. ${inr(totals.claims)} claims` : `to ${totals.list.length - noBank} bank accounts`],
        ]}
      />
      <RulesLine />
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
    </>
  )
}
