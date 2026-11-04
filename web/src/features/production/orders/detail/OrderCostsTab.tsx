import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { fmtDate, money, r2 } from '@/shared/lib/format'
import type { OrderCost } from './orderDetail'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline } from '@/shared/ui/Layout'

interface Props {
  costs: readonly OrderCost[]
  fee: number
  costTotal: number
  onAdd: () => void
}

export function OrderCostsTab({ costs, fee, costTotal, onAdd }: Props) {
  return (
    <Card>
      <CardHead
        title="Pass-through costs"
        actions={
          <Btn size="sm" onClick={onAdd}>
            ＋ Add cost
          </Btn>
        }
      />
      <DataTable
        frame={false}
        noun="costs"
        min={520}
        cols={[{ l: 'Date', w: 110, f: 0 }, { l: 'Type' }, { l: 'Paid by', w: 150, f: 0 }, { l: 'Amount', w: 110, f: 0, num: true }]}
        rows={costs.map((c) => ({
          id: c.id,
          c: [
            { v: fmtDate(c.at), mono: true, sort: +c.at },
            { v: c.what },
            { v: c.by },
            { v: money(c.amt), mono: true, sort: c.amt },
          ],
        }))}
        emptyText="Nothing has been paid out on this order yet. When a county or courier fee is paid, record it with ＋ Add cost so it is billed at cost."
      />
      <Inline className="border-t border-t-border p-4" wrap gap={12} align={false}>
        <span className="tf-muted text-13">
          Product fee {money(fee)} + costs {money(costTotal)} =
        </span>
        <b className="font-mono tabular-nums">{money(r2(fee + costTotal))}</b>
        <span className="tf-muted text-13 ml-auto">
          Costs are reimbursed at cost — no margin applied.
        </span>
      </Inline>
    </Card>
  )
}
