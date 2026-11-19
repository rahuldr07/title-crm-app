import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Checkbox, Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import type { CostBody } from '@/domain/orders/orders.api'
import { CHARGE_WORDS, PAID_WORDS, chargeSchema, costSchema } from './costSchema'

type Refused = string | null | Promise<string | null>

export function CostForm({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (what: string, amount: number) => Refused }) {
  const form = useZodForm(costSchema, { what: '', amount: '' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={({ what, amount }) => {
        void Promise.resolve(onSubmit(what, amount)).then((refused) => refused && alert.fail(refused))
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="What for" name="what">
          <Input field placeholder="County copy fee" />
        </Field>
        <Field label="Amount" name="amount">
          <Input field mono type="number" step="0.01" min="0" placeholder="12.50" />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add</Btn>
      </FormActions>
    </Form>
  )
}

const KINDS = Object.entries(CHARGE_WORDS) as [CostBody['kind'], string][]
const PAID = Object.entries(PAID_WORDS) as [NonNullable<CostBody['paid_how']>, string][]

export function ChargeForm({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (body: CostBody) => Refused }) {
  const form = useZodForm(chargeSchema, { kind: 'county_copy', what: '', payee: '', paidHow: 'company_card', receipt: false, amount: '' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={(v) => {
        const body: CostBody = { description: v.what || CHARGE_WORDS[v.kind], amount: v.amount.toFixed(2), kind: v.kind, paid_how: v.paidHow, has_receipt: v.receipt, ...(v.payee ? { payee: v.payee } : {}) }
        void Promise.resolve(onSubmit(body)).then((refused) => refused && alert.fail(refused))
      }}
    >
      <FormAlert alert={alert} bottom={12} />
      <Fields>
        <Field label="Kind" name="kind">
          <Select field options={KINDS} />
        </Field>
        <Field label="Amount" name="amount">
          <Input field mono type="number" step="0.01" min="0" placeholder="4.50" />
        </Field>
      </Fields>
      <Fields>
        <Field label="Paid to" name="payee">
          <Input field placeholder="Cambria County Recorder" />
        </Field>
        <Field label="Paid how" name="paidHow">
          <Select field options={PAID} />
        </Field>
      </Fields>
      <Field label="What for, optional unless Other" name="what">
        <Input field placeholder="Two certified deed copies" />
      </Field>
      <Field layout="wrap" name="receipt" label="I have a receipt">
        <Checkbox field />
      </Field>
      <p className="m-0 text-13">Everyone on the order sees charges. Nobody has to approve them.</p>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add the charge</Btn>
      </FormActions>
    </Form>
  )
}
