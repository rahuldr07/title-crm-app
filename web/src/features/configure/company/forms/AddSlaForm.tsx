import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input, Select } from '@/shared/ui/Controls'
import { PRODUCTS } from '@/data/catalog'
import { addSla, useSla } from '@/domain/assignment/turnaround'
import { useClients } from '@/domain/company/clients'
import { useSession } from '@/domain/auth/SessionProvider'
import { slaSchema } from './slaSchema'

export function AddSlaForm({ onCancel, onDone }: { onCancel: () => void; onDone: (m: string) => void }) {
  const { me } = useSession()
  const clients = useClients()
  const form = useZodForm(slaSchema(useSla()), { cl: clients[0]?.n ?? '', pr: 'Any', h: '24' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ cl, pr, h }) => {
        const refused = addSla(me, { cl, pr, h })
        if (refused) return alert.fail(refused)
        onDone(`${cl} · ${pr} — ${h}h`)
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        <Field label="Client" name="cl" deps={['pr']}>
          <Select field id="sla-cl" options={clients.map((c) => [c.n, c.n] as const)} />
        </Field>
        <Field label="Product" name="pr">
          <Select
            field
            id="sla-pr"
            options={[
              ['Any', 'Any product — covers everything for this client'] as const,
              ...PRODUCTS.map((p) => [p.id, `${p.id} — ${p.n}`] as const),
            ]}
          />
        </Field>
        <Field label="Turnaround" name="h" hint="A client × product rule beats a client × Any rule, which beats the fallback.">
          <Input field mono id="sla-h" type="number" min={1} max={336} style={{ width: 90 }} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add rule</Btn>
      </FormActions>
    </Form>
  )
}
