import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'

export function LatestPay({
  month,
  net,
  gross,
  deductions,
  unpaidDays = 0,
  onOpen,
}: {
  month: string
  net: string
  gross: string
  deductions: string
  unpaidDays?: number
  onOpen: () => void
}) {
  return (
    <Card padded>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Label>{month}</Label>
          <p className="font-mono tabular-nums text-title">{net}</p>
          <Note top={8}>Net pay</Note>
        </div>
        <Btn variant="outline" onClick={onOpen} aria-label={`Open the ${month} payslip`}>
          Open the payslip
        </Btn>
      </div>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm">
        <span>
          Earned <b className="font-mono tabular-nums">{gross}</b>
        </span>
        <span>
          Taken off <b className="font-mono tabular-nums">{deductions}</b>
        </span>
        {unpaidDays ? (
          <span>
            {unpaidDays} unpaid day{unpaidDays === 1 ? '' : 's'}
          </span>
        ) : null}
      </p>
    </Card>
  )
}
