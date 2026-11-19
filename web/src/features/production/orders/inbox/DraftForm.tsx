import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { useClients } from '@/domain/company/clients'
import { useBook } from '@/domain/clients/clientBook'
import { useCoverage } from '@/domain/counties/counties'
import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import { draftSchema } from './draftSchema'
import { changeOf, valuesOf } from './draftText'

export function DraftForm({ draft, onCancel, onSave }: { draft: WireDraft; onCancel: () => void; onSave: (change: DraftChange) => Promise<string | null> }) {
  const form = useZodForm(draftSchema, valuesOf(draft))
  const alert = useFormAlert()
  const clients = useClients().filter((c) => c.id)
  const products = useBook().products.filter((p) => p.active)
  const counties = useCoverage().counties.filter((c) => c.id)
  return (
    <Form form={form} onSubmit={(v) => void onSave(changeOf(v)).then((refused) => refused && alert.fail(refused))}>
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Client" name="client">
          <Select field options={[['', 'Choose a client'], ...clients.map((c) => [c.id ?? '', c.dn || c.n] as const)]} />
        </Field>
        <Field label="Client file number" name="file">
          <Input field mono />
        </Field>
        <Field label="Product" name="product">
          <Select field options={[['', 'Choose a product'], ...products.map((p) => [p.id, `${p.code} — ${p.name}`] as const)]} />
        </Field>
        <Field label="Turnaround" name="tier">
          <Select field options={[['standard', 'Standard'], ['priority', 'Priority'], ['rush', 'Rush']]} />
        </Field>
        <Field label="Street" name="street" wide>
          <Input field />
        </Field>
        <Field label="City" name="city">
          <Input field />
        </Field>
        <Field label="State" name="state">
          <Input field mono />
        </Field>
        <Field label="ZIP" name="zip">
          <Input field mono />
        </Field>
        <Field label="County" name="county">
          <Select field options={[['', 'Choose a county'], ...counties.map((c) => [c.id ?? '', `${c.n}, ${c.st}`] as const)]} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Save draft</Btn>
      </FormActions>
    </Form>
  )
}
