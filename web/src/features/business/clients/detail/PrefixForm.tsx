import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import { addPrefix } from './prefixes'
import { prefixSchema } from './prefixSchema'
import type { Client } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'

export function PrefixForm({
  client,
  onCancel,
  onDone,
}: {
  client: Client
  onCancel: () => void
  onDone: (message: string) => void
}) {
  const { me } = useSession()
  const form = useZodForm(prefixSchema(client), { prefix: client.dn })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ prefix }) => {
        const refused = addPrefix(me, client.n, prefix)
        if (refused) return alert.fail(refused)
        onDone(`${prefix} added — mail carrying it now resolves to ${client.n}`)
      }}
    >
      <FormAlert alert={alert} margin="0 0 14px" />

      <Field
        label="Prefix"
        hint={`Any incoming order number starting with this resolves to ${client.n}. Keep them distinct — an ambiguous prefix routes mail to the wrong client silently.`}
        name="prefix"
      >
        <Input field mono placeholder={`${client.dn}OH-`} />
      </Field>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add</Btn>
      </FormActions>
    </Form>
  )
}
