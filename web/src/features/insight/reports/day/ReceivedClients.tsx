import { useGo } from '@/shared/hooks/useGo'
import { Meter } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { FocusHead } from '@/features/insight/reports/FocusKpis'
import { useSession } from '@/domain/auth/SessionProvider'
import { invoicesNow } from '@/domain/invoices/invoices'
import { useInvoiceStore } from '@/domain/invoices/invoiceStore'
import { totalCents, totalLabel } from '@/domain/orders/orderFee'
import type { EditedOrder } from '@/domain/orders/orders'
import type { Client } from '@/data/types'
import { intakeByClient, quietClients } from './intake'

export function ReceivedClients({
  os,
  clients,
  books,
  scope,
  on,
  onBack,
}: {
  os: EditedOrder[]
  clients: string[]
  books: Client[]
  scope: string
  on: string
  onBack: () => void
}) {
  const navigate = useGo()
  const pricing = useSession().can('pricing')
  useInvoiceStore()
  const quiet = quietClients(books, clients, invoicesNow(books))

  return (
    <>
      <FocusHead title={`${clients.length} client${clients.length === 1 ? '' : 's'} ordered — ${scope}`} onBack={onBack}>
        {quiet.length ? `${quiet.length} on the books sent nothing.` : 'Every client on the books ordered.'}{' '}
        {pricing ? 'Volume alone does not say who matters; the value column does.' : null}
      </FocusHead>

      <SectionHead>Who ordered</SectionHead>
      <DataTable
        noun="clients"
        min={pricing ? 760 : 630}
        cols={[
          { l: 'Client', w: 190, f: 0 },
          { l: 'Orders', w: 120, f: 0, num: true },
          { l: 'Share of intake' },
          ...(pricing ? [{ l: 'Value', w: 130, f: 0, num: true }] : []),
          { l: 'Terms', w: 140, f: 0 },
        ]}
        rows={intakeByClient(os, books).map((x) => ({
          id: x.n,
          c: [
            { v: x.n, small: true },
            { v: x.count, mono: true },
            {
              raw: (
                <>
                  <Meter value={x.pct} max={100} />
                  <div className="tf-cell-sub">{x.pct}%</div>
                </>
              ),
              sort: x.count,
            },
            ...(pricing ? [{ v: totalLabel(x.value), mono: true, sort: totalCents(x.value) }] : []),
            { v: x.terms, small: true, tone: 'gr' },
          ],
        }))}
        emptyText={`No client ordered ${on}. Pick another day above to see who sent work.`}
      />

      {quiet.length ? (
        <>
          <SectionHead>On the books, but nothing {on}</SectionHead>
          <Card padded>
            <List bare>
              {quiet.map((c) => (
                <ListItem
                  key={c.n}
                  title={c.n}
                  detail={`${c.orders.toLocaleString()} order${c.orders === 1 ? '' : 's'} all time · terms ${c.terms}`}
                  right={
                    <Btn
                      variant="outline"
                      size="sm"
                      aria-label={`Open ${c.n}`}
                      onClick={() => navigate({ to: '/clients/$clientCode', params: { clientCode: c.n } })}
                    >
                      Open
                    </Btn>
                  }
                />
              ))}
            </List>
            <Note top={12}>
              A quiet day is not a lost client, but a quiet fortnight usually is. This is the list worth checking against.
            </Note>
          </Card>
        </>
      ) : null}
    </>
  )
}
