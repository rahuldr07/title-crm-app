import { z } from 'zod/mini'
import { Btn } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useSession } from '@/domain/auth/SessionProvider'
import { priceFor, setClientPrice, standardPrice } from '@/domain/clients/clientPrices'
import { money } from '@/shared/lib/format'
import type { Product } from '@/data/types'

const schema = z.object({
  price: z.string().check(
    z.trim(),
    z.refine((v) => !v || Number(v) > 0, 'A price above zero, or leave it empty for the standard price.'),
  ),
})

export function PriceForm({ client, product, onCancel, onDone }: { client: string; product: Product; onCancel: () => void; onDone: (text: string) => void }) {
  const { me } = useSession()
  const own = priceFor(client, product.id)
  const std = standardPrice(product.id)
  const form = useZodForm(schema, { price: own === std ? '' : own.toFixed(2) })
  const alert = useFormAlert()
  return (
    <Form
      form={form}
      onSubmit={({ price }) => {
        const amount = price ? Number(price) : null
        const refused = setClientPrice(me, client, product.id, amount)
        if (refused) return alert.fail(refused)
        onDone(amount === null || amount === std ? `${product.n} back to the standard ${money(std)}` : `${product.n} at ${money(amount)}`)
      }}
    >
      <FormAlert alert={alert} margin="0 0 14px" />
      <Field label={`${product.n} for ${client} (USD)`} name="price" hint={`Standard price ${money(std)}. Leave empty to use it. New orders take this price; orders already in keep theirs.`}>
        <Input field mono inputMode="decimal" prefix="$" autoComplete="off" />
      </Field>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Save price</Btn>
      </FormActions>
    </Form>
  )
}
