import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'
import { useConfirm } from '@/shared/ui/Confirm'
import { useUi } from '@/shared/ui/UiProvider'
import { Refusal } from '@/shared/lib/refusal'
import { fmtDate } from '@/shared/lib/format'
import { usd } from '@/domain/clients/clients.map'
import { sumMoney } from '@/domain/invoices/invoices.map'
import { etWall } from '@/domain/orders/orders.map'
import { useOrderPage, useOrderPageWrites } from '@/domain/orders/useOrderPage'
import { CostForm } from './CostForm'

export function ServerCostsTab({ uuid, order, fee }: { uuid: string; order: string; fee: string | null }) {
  const page = useOrderPage(uuid)
  const writes = useOrderPageWrites(uuid)
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const costs = page.costs ?? []
  const total = sumMoney(costs.map((c) => c.amount))

  if (page.failed) return <Banner tone="warning" title="The costs could not be read from the server">Reload to try again.</Banner>

  const add = () =>
    openModal({
      title: `Add a cost to ${order}`,
      body: (
        <CostForm
          onCancel={closeModal}
          onSubmit={async (what, amount) => {
            const refused = await writes.addCost(what.trim(), amount.toFixed(2), true)
            if (refused) return refused
            closeModal()
            toast({ title: 'Cost added', rec: order })
            return null
          }}
        />
      ),
    })

  return (
    <Card>
      <CardHead
        title="Pass-through costs"
        actions={
          <Btn size="sm" onClick={add}>
            ＋ Add cost
          </Btn>
        }
      />
      {page.loading ? <Note margin="12px 16px">Loading the costs.</Note> : null}
      <DataTable
        frame={false}
        noun="costs"
        min={520}
        cols={[{ l: 'Date', w: 110, f: 0 }, { l: 'What for' }, { l: 'Amount', w: 110, f: 0, num: true }, { l: '', w: 110, f: 0, sort: false }]}
        rows={costs.map((c) => ({
          id: c.id,
          c: [
            { v: fmtDate(etWall(c.created_at)), mono: true, sort: +etWall(c.created_at) },
            { v: c.description },
            { v: usd(c.amount), mono: true, sort: Number(c.amount) },
            {
              raw: (
                <Btn
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    ask({
                      intent: 'loss',
                      title: `Remove ${c.description}?`,
                      body: 'The cost is taken off the order and will not be billed.',
                      confirm: 'Remove cost',
                      cancel: 'Keep it',
                      onConfirm: async () => {
                        const refused = await writes.removeCost(c.id)
                        if (refused) throw new Refusal(refused)
                        toast({ title: 'Cost removed', rec: order })
                      },
                    })
                  }
                >
                  Remove
                </Btn>
              ),
            },
          ],
        }))}
        emptyText="No costs yet. They are billed at cost."
      />
      <Inline className="border-t border-t-border p-4" wrap gap={12} align={false}>
        <span className="text-13">
          {fee ? `Product fee ${usd(fee)} + costs ${usd(total)} =` : `Costs ${usd(total)}`}
        </span>
        {fee ? <b className="font-mono tabular-nums">{usd(sumMoney([fee, total]))}</b> : null}
      </Inline>
    </Card>
  )
}
