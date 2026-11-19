import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { bookRefusal, useBook } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import type { WireRate } from '@/domain/clients/clients.api'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { rateSchema } from './rateSchema'

const ALL = 'all'
const THIS = 'this'
const ANY = ''

export function RateForm({
  clientId,
  clientName,
  card,
  onCancel,
  onDone,
}: {
  clientId: string
  clientName: string
  card?: WireRate | undefined
  onCancel: () => void
  onDone: (message: string) => void
}) {
  const { products } = useBook()
  const writes = useBookWrites()
  const alert = useFormAlert()
  const form = useZodForm(rateSchema(!!card), {
    pr: card?.product_id ?? ANY,
    scope: card && card.client_id === null ? ALL : THIS,
    from: card ? fmtDate(parseIso(card.effective_from)) : '',
    amount: card?.amount ?? '',
    priority: card?.priority_surcharge ?? '',
    rush: card?.rush_surcharge ?? '',
  })

  return (
    <Form
      form={form}
      onSubmit={({ pr, scope, from, amount, priority, rush }) => {
        const denied = bookRefusal('manageRates', 'rates.manage', 'Changing a rate card')
        if (denied) return alert.fail(denied)
        const done = (failed: string | null) => (failed ? alert.fail(failed) : onDone(card ? 'Rate saved' : 'Rate added'))
        const extras = { ...(priority ? { priority_surcharge: priority } : {}), ...(rush ? { rush_surcharge: rush } : {}) }
        if (card) void writes.changeRate(card.id, { amount, ...extras }).then(done)
        else
          void writes
            .addRate({
              client_id: scope === ALL ? null : clientId,
              product_id: pr || null,
              effective_from: from,
              amount,
              ...extras,
            })
            .then(done)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Applies to" name="scope" hint={card ? 'Fixed once the card exists. Add a new card to change it.' : undefined}>
          <Select
            field
            id="rt-scope"
            disabled={!!card}
            options={[
              [THIS, `${clientName} only`],
              [ALL, 'Every client without a card of their own'],
            ]}
          />
        </Field>
        <Field label="Product" name="pr">
          <Select
            field
            id="rt-pr"
            disabled={!!card}
            why={card ? 'Fixed once the card exists. Add a new card to change it.' : undefined}
            options={[
              [ANY, 'Any product'] as const,
              ...products.filter((p) => p.active || p.id === card?.product_id).map((p) => [p.id, `${p.name} (${p.code})`] as const),
            ]}
          />
        </Field>
        <Field label="Effective from" name="from" hint={card ? 'Fixed once the card exists. Add a new card to change it.' : 'The first day this price is charged. A later card takes over from its own day.'}>
          <Input field mono id="rt-from" placeholder="MM/DD/YYYY" autoComplete="off" disabled={!!card} />
        </Field>
        <Field label="Price per order (USD)" name="amount">
          <Input field mono id="rt-amount" inputMode="decimal" placeholder="29.00" autoComplete="off" />
        </Field>
        <Field label="Priority surcharge (USD)" name="priority" hint="Leave blank for the server’s default.">
          <Input field mono id="rt-pri" inputMode="decimal" autoComplete="off" />
        </Field>
        <Field label="Rush surcharge (USD)" name="rush" hint="Leave blank for the server’s default.">
          <Input field mono id="rt-rush" inputMode="decimal" autoComplete="off" />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>{card ? 'Save' : 'Add rate'}</Btn>
      </FormActions>
    </Form>
  )
}
