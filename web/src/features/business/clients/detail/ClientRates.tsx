import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Card } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { DataTable } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { usd } from '@/domain/clients/clients.map'
import type { WireRate } from '@/domain/clients/clients.api'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { wallNow } from '@/shared/lib/clock'
import { STANDING, standings } from './rateStanding'
import { RateForm } from './RateForm'

export function ClientRates({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { rates, products } = useBook()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const writes = useBookWrites()
  const gate = blockedBy(bookRefusal('manageRates', 'rates.manage', 'Changing a rate card'))

  const mine = rates
    .filter((r) => r.client_id === clientId || r.client_id === null)
    .sort((a, b) => Number(a.client_id === null) - Number(b.client_id === null) || b.effective_from.localeCompare(a.effective_from))
  const standing = standings(mine, iso(wallNow()))
  const codeOf = (id: string | null) => (id ? (products.find((p) => p.id === id)?.code ?? id) : 'Any')
  const nameOf = (id: string | null) => {
    const p = id ? products.find((x) => x.id === id) : undefined
    return p ? `${p.name} (${p.code})` : codeOf(id)
  }

  const edit = (card?: WireRate) =>
    openModal({
      title: card ? 'Change this rate' : `Add a rate for ${clientName}`,
      body: (
        <RateForm
          clientId={clientId}
          clientName={clientName}
          card={card}
          onCancel={closeModal}
          onDone={(m) => {
            closeModal()
            toast({ title: m, rec: clientName })
          }}
        />
      ),
    })

  const confirmRemove = (card: WireRate) =>
    ask({
      intent: 'loss',
      title: 'Remove this rate?',
      body: `${codeOf(card.product_id)} from ${fmtDate(parseIso(card.effective_from))} at ${usd(card.amount)} stops applying to new orders.`,
      confirm: 'Remove the rate',
      cancel: 'Keep it',
      onConfirm: async () => {
        const refused = bookRefusal('manageRates', 'rates.manage', 'Changing a rate card') ?? (await writes.removeRate(card.id))
        if (refused) throw new Refusal(refused)
        toast({ title: 'Rate removed', rec: clientName })
      },
    })

  return (
    <section aria-labelledby="cl-rates">
      <SectionHead
        id="cl-rates"
        action={
          <Btn size="sm" variant="outline" {...gate} onClick={() => edit()}>
            Add a rate
          </Btn>
        }
      >
        Rate cards that price {clientName}
      </SectionHead>
      <Note margin="0 0 12px">The newest card in force wins; this client’s own cards beat cards for every client.</Note>
      <Card>
      <DataTable
        frame={false}
        noun="rates"
        min={890}
        cols={[
          { l: 'Product', w: 180, f: 0 },
          { l: 'Standing', w: 120, f: 0 },
          { l: 'Applies to', w: 150, f: 0 },
          { l: 'From', w: 110, f: 0 },
          { l: 'Price', w: 100, f: 0, num: true },
          { l: 'Priority', w: 100, f: 0 },
          { l: 'Rush', w: 100, f: 0 },
          { l: '', w: 150, f: 0, sort: false },
        ]}
        rows={mine.map((r) => ({
          id: r.id,
          c: [
            { v: nameOf(r.product_id), sort: codeOf(r.product_id) },
            (() => {
              const [label, kind] = STANDING[standing.get(r.id) ?? 'superseded']
              return { v: label, chip: kind }
            })(),
            { v: r.client_id ? clientName : 'Every client' },
            { v: fmtDate(parseIso(r.effective_from)), sort: r.effective_from },
            { v: usd(r.amount), mono: true },
            { v: `+${usd(r.priority_surcharge)}`, mono: true },
            { v: `+${usd(r.rush_surcharge)}`, mono: true },
            {
              raw: (
                <Inline gap={6} wrap={false}>
                  <Btn variant="outline" size="sm" {...gate} onClick={() => edit(r)}>
                    Change
                  </Btn>
                  <Btn variant="outline" size="sm" {...gate} onClick={() => confirmRemove(r)}>
                    Remove
                  </Btn>
                </Inline>
              ),
            },
          ],
        }))}
        emptyText={`No rate card prices ${clientName} yet. Add one, or a card for every client.`}
      />
      </Card>
    </section>
  )
}
