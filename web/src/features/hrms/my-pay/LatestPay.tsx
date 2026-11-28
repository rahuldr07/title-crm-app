import { PAY_WORDS } from '@/domain/payroll/payWords'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'

export function LatestPay({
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
    <Card>
      <CardHead
        title={`Latest payslip · ${month}`}
        actions={
          <Btn variant="outline" onClick={onOpen} aria-label={`Open the ${month} payslip`}>
            Open the payslip
          </Btn>
        }
      />
      <CardBody>
        <Kpis label={`${month} pay`}>
          {parts.map(([label, value]) => (
            <Kpi key={label} title={label} value={<span className="font-mono">{value}</span>} />
          ))}
          <Kpi title={PAY_WORDS.paid} value={<span className="font-mono">{paid}</span>} tone="ok" />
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
