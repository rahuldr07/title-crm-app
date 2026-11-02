import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { FormActions } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import { usd } from '@/domain/clients/clients.map'
import type { WireRate } from '@/domain/clients/clients.api'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { RateForm } from './RateForm'

export function ClientRates({ clientId, clientName }: { clientId: string; clientName: string }) {
  const { rates, products, caps } = useBook()
  const { openModal, closeModal, toast } = useUi()
  const writes = useBookWrites()
  const refuse = useRefusal()

  const mine = rates
    .filter((r) => r.client_id === clientId || r.client_id === null)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))
  const codeOf = (id: string | null) => (id ? (products.find((p) => p.id === id)?.code ?? id) : 'Any')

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
            toast(m)
          }}
        />
      ),
    })

  const confirmRemove = (card: WireRate) =>
    openModal({
      title: 'Remove this rate?',
      body: (
        <>
          <Note plain size="body">
            <b>
              {codeOf(card.product_id)} from {fmtDate(parseIso(card.effective_from))}
            </b>{' '}
            at {usd(card.amount)} stops applying to new orders.
          </Note>
          <FormActions>
            <Btn variant="outline" onClick={closeModal}>
              Keep it
            </Btn>
            <Btn
              variant="destructive"
              onClick={() =>
                void (async () => {
                  const refused = bookRefusal('manageRates', 'rates.manage', 'Changing a rate card') ?? (await writes.removeRate(card.id))
                  refuse(refused)
                  closeModal()
                  if (!refused) toast('Rate removed')
                })()
              }
            >
              Remove
            </Btn>
          </FormActions>
        </>
      ),
    })

  return (
    <Card>
      <CardHead
        title={`Rate cards that price ${clientName}`}
        actions={
          <Btn size="sm" disabled={!caps.manageRates} why="Changing rates needs the “rates.manage” capability. Ask an admin to grant it." onClick={() => edit()}>
            ＋ Add rate
          </Btn>
        }
      />
      <DataTable
        frame={false}
        noun="rates"
        min={760}
        cols={[
          { l: 'Product', w: 110, f: 0 },
          { l: 'Applies to', w: 150, f: 0 },
          { l: 'From', w: 110, f: 0 },
          { l: 'Price', w: 100, f: 0 },
          { l: 'Priority', w: 100, f: 0 },
          { l: 'Rush', w: 100, f: 0 },
          { l: '', w: 150, f: 0, sort: false },
        ]}
        rows={mine.map((r) => ({
          id: r.id,
          c: [
            { v: codeOf(r.product_id), mono: true },
            { v: r.client_id ? clientName : 'Every client' },
            { v: fmtDate(parseIso(r.effective_from)), mono: true, sort: r.effective_from },
            { v: usd(r.amount), mono: true },
            { v: `+${usd(r.priority_surcharge)}`, mono: true },
            { v: `+${usd(r.rush_surcharge)}`, mono: true },
            {
              raw: (
                <Inline gap={6} wrap={false}>
                  <Btn variant="outline" size="sm" disabled={!caps.manageRates} why="Changing rates needs the “rates.manage” capability. Ask an admin to grant it." onClick={() => edit(r)}>
                    Change
                  </Btn>
                  <Btn variant="outline" size="sm" disabled={!caps.manageRates} why="Changing rates needs the “rates.manage” capability. Ask an admin to grant it." onClick={() => confirmRemove(r)}>
                    Remove
                  </Btn>
                </Inline>
              ),
            },
          ],
        }))}
        emptyText={`No rate card prices ${clientName} yet. Add one, or a card for every client.`}
      />
      <Note className="px-5 pb-4" top={10}>
        The newest card whose day has come wins, and a card for this client beats one for every client. Amounts are exact
        dollars and cents from the server.
      </Note>
    </Card>
  )
}
