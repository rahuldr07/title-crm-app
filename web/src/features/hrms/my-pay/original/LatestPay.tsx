import { PAY_WORDS } from '@/domain/payroll/payWords'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'

const MAIN_LABEL: Record<string, string> = { 'Gross earnings': 'Earned', Deductions: 'Taken off' }

export function OriginalLatestPay({
  month,
  paid,
  parts,
  unpaidDays = 0,
  onOpen,
}: {
  month: string
  paid: string
  parts: readonly [string, string][]
  unpaidDays?: number
  onOpen: () => void
}) {
  return (
    <Card padded>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Label>{month}</Label>
          <p className="font-mono tabular-nums text-title">{paid}</p>
          <Note top={8}>{PAY_WORDS.paid}</Note>
        </div>
        <Btn variant="outline" onClick={onOpen} aria-label={`Open the ${month} payslip`}>
          Open the payslip
        </Btn>
      </div>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {parts.map(([label, value]) => (
          <span key={label}>
            {MAIN_LABEL[label] ?? label} <b className="font-mono tabular-nums">{value}</b>
          </span>
        ))}
        {unpaidDays ? (
          <span>
            {unpaidDays} unpaid day{unpaidDays === 1 ? '' : 's'}
          </span>
        ) : null}
      </p>
    </Card>
  )
}
