import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { addSla, useSla } from '@/domain/assignment/turnaround'
import { useClients } from '@/domain/company/clients'
import { useSession } from '@/domain/auth/SessionProvider'
import { slaSchema } from './slaSchema'
import { bookRefusal, useBook, useProducts } from '@/domain/clients/clientBook'
import { useBookWrites } from '@/domain/clients/useBookServer'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function AddSlaForm({ onCancel, onDone }: { onCancel: () => void; onDone: (spec: ToastSpec) => void }) {
  const { me } = useSession()
  const clients = useClients()
  const { server } = useBook()
  const form = useZodForm(slaSchema(useSla(), server ? 720 : 336), { cl: clients[0]?.n ?? '', pr: 'Any', h: '24' })
  const alert = useFormAlert()
  const writes = useBookWrites()
  const products = useProducts()

  return (
    <Form
      form={form}
      onSubmit={({ cl, pr, h }) => {
        if (server) {
          const denied = bookRefusal('manageWorkflow', 'settings.workflow.manage', 'Changing turnaround and SLA settings')
          if (denied) return alert.fail(denied)
          void writes.addRule(cl, pr, h).then((failed) => (failed ? alert.fail(failed) : onDone({ title: 'Rule added', rec: `${cl} · ${pr}`, text: `${h}h` })))
          return
        }
        const refused = addSla(me, { cl, pr, h })
        if (refused) return alert.fail(refused)
        onDone({ title: 'Rule added', rec: `${cl} · ${pr}`, text: `${h}h` })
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
              ...products.map((p) => [p.id, `${p.id} — ${p.n}`] as const),
            ]}
          />
        </Field>
        <Field label="Turnaround" name="h" hint="A client × product rule beats a client × Any rule, which beats the fallback.">
          <Input field mono id="sla-h" type="number" min={1} max={server ? 720 : 336} style={{ width: 90 }} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add rule</Btn>
      </FormActions>
    </Form>
  )
}
