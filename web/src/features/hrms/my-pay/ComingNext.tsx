import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import type { ComingRow } from './myPay'

export function ComingNext({ month, rows, show, before }: { month: string; rows: readonly ComingRow[]; show: (amount: number) => string; before?: string | undefined }) {
  if (!rows.length) return null
  return (
    <Card>
      <CardHead title="Upcoming payroll" eyebrow={`${before ? `${before} · ` : ''}Expected on the ${month} payslip`} />
      <List bare>
        {rows.map((r) => (
          <ListItem
            key={r.id}
            wrap
            title={r.title}
            detail={r.detail}
            right={r.amount === undefined ? null : <b className="font-mono tabular-nums whitespace-nowrap">{`${r.sign ?? ''} ${show(r.amount)}`.trim()}</b>}
          />
        ))}
      </List>
    </Card>
  )
}
