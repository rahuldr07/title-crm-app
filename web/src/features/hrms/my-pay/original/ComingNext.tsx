import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import type { ComingRow } from '@/features/hrms/my-pay/myPay'

const MAIN_TITLE: Record<string, string> = { 'Overtime approved': 'Overtime approved so far' }

export function OriginalComingNext({ month, rows, show, before }: { month: string; rows: readonly ComingRow[]; show: (amount: number) => string; before?: string | undefined }) {
  if (!rows.length) return null
  return (
    <Card>
      <CardHead title={`Coming on the ${month} payslip`} eyebrow={before} />
      <List bare>
        {rows.map((r) => (
          <ListItem
            key={r.id}
            wrap
            title={MAIN_TITLE[r.title] ?? r.title}
            detail={r.detail}
            right={r.amount === undefined ? null : <b className="font-mono tabular-nums whitespace-nowrap">{`${r.sign ?? ''} ${show(r.amount)}`.trim()}</b>}
          />
        ))}
      </List>
    </Card>
  )
}
