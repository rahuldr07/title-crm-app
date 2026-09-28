import { useWatch } from 'react-hook-form'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import type { PettyConfig, PettyEntry } from '@/data/types'
import { inr } from '@/domain/company/money'
import { now } from '@/shared/lib/clock'
import { useStaff } from '@/domain/people/roster'
import { Combobox } from '@/shared/ui/Combobox'
import { Input, Select } from '@/shared/ui/Controls'
import { entrySchema } from './entrySchema'

export function EntryForm({
  balance,
  cfg,
  onSubmit,
  onCancel,
}: {
  balance: number
  cfg: PettyConfig
  onSubmit: (entry: Omit<PettyEntry, 'id'>) => string | null
  onCancel: () => void
}) {
  const staff = useStaff()
  const people = staff.filter((s) => s.active !== false)
  const form = useZodForm(entrySchema(balance), { kind: 'debit', amount: '', what: '', by: people[0]?.n ?? '', ref: '' })
  const alert = useFormAlert()
  const [kind, amount] = useWatch({ control: form.control, name: ['kind', 'amount'] })

  const amt = Number(amount) || 0
  const after = kind === 'credit' ? balance + amt : balance - amt

  return (
    <Form
      form={form}
      onSubmit={({ kind, amount, what, by, ref }) => {
        const refused = onSubmit({
          d: now(),
          kind,
          what,
          amt: amount,
          by,
          ref: ref || '—',
          receipt: !!ref && ref.toLowerCase() !== 'none',
        })
        if (refused) alert.fail(refused)
      }}
    >
      <Fields>
        <Field label="Money in or out" name="kind">
          <Select
            field
            id="pe-k"
            options={[
              ['debit', 'Paid out — debit'],
              ['credit', 'Put in — credit'],
            ]}
          />
        </Field>
        <Field label="Amount" name="amount">
          <Input field mono id="pe-a" type="number" min={1} step={1} placeholder="1240" />
        </Field>
      </Fields>

      <Field label="What for" name="what">
        <Input field id="pe-w" placeholder="County copy fees — Cambria" autoComplete="off" />
      </Field>

      <Fields>
        <Field label="Who took it" name="by">
          <Combobox field id="pe-b" options={people.map((p) => [p.n, p.n] as const)} />
        </Field>
        <Field label="Receipt or voucher number" name="ref">
          <Input field mono id="pe-r" placeholder="CM-8841" autoComplete="off" />
        </Field>
      </Fields>

      <div
        className="rw bg-tint rounded-[9px] py-3 px-3.5 mt-1.5"
      >
        <span className="gr">=</span>
        <span>
          <b>
            {inr(balance)} {kind === 'credit' ? '+' : '−'} {inr(amt)} = {inr(after)}
          </b>
          <div className="sd gr">
            The balance after this entry. Worked out here so it is never carried in anyone’s head.
          </div>
        </span>
        <span />
      </div>

      {after < 0 ? (
        <Banner kind="d" icon="⚑" margin="10px 0 0">
          <b>That would take the box below zero.</b> Either the float needs topping up first, or an
          earlier entry is wrong.
        </Banner>
      ) : null}

      {kind === 'debit' && amt > cfg.limit ? (
        <Banner kind="r" icon="⚠" margin="10px 0 0">
          Above the {inr(cfg.limit)} cash ceiling. This should go by bank transfer against an
          invoice, so there is a second record of it.
        </Banner>
      ) : null}

      <FormAlert alert={alert} margin="10px 0 0" />

      <FormActions>
        <Btn variant="ghost" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Record it</Btn>
      </FormActions>
    </Form>
  )
}
