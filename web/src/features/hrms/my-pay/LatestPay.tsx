import { PAY_WORDS } from '@/domain/payroll/payWords'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { useVariant } from '@/shared/lib/appearance'
import { OriginalLatestPay } from './original/LatestPay'

const DETAIL: Record<string, string> = { 'Gross earnings': 'Before deductions', Deductions: 'Amount deducted' }

type LatestPayProps = {
  month: string
  paid: string
  parts: readonly [string, string][]
  unpaidDays?: number
  onOpen: () => void
}

export function LatestPay(p: LatestPayProps) {
  return useVariant() === 'reference' ? <ReferenceLatestPay {...p} /> : <OriginalLatestPay {...p} />
}

function ReferenceLatestPay({
  month,
  paid,
  parts,
  unpaidDays = 0,
  onOpen,
}: LatestPayProps) {
  return (
    <Card>
      <CardHead
        title={`Latest salary · ${month}`}
        actions={
          <Btn variant="outline" onClick={onOpen} aria-label={`Open the ${month} payslip`}>
            View payslip
          </Btn>
        }
      />
      <CardBody>
        <Kpis label={`${month} pay`}>
          {parts.map(([label, value]) => (
            <Kpi key={label} title={label} value={value} detail={DETAIL[label]} />
          ))}
          <Kpi title={PAY_WORDS.paid} value={paid} tone="ok" detail="Net pay" />
        </Kpis>
        {unpaidDays ? (
          <Note top={12}>
            {unpaidDays} unpaid day{unpaidDays === 1 ? '' : 's'}
          </Note>
        ) : null}
      </CardBody>
    </Card>
  )
}
