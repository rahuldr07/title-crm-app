import { useWatch } from 'react-hook-form'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import type { PettyCount } from '@/data/types'
import { inr } from '@/domain/company/money'
import { now } from '@/shared/lib/clock'
import { Note } from '@/shared/ui/Layout'
import { Input } from '@/shared/ui/Controls'
import { countSchema, readCount } from './countSchema'

export function CountForm({
  expected,
  countedBy,
  onSubmit,
  onCancel,
}: {
  expected: number
  countedBy: string
  onSubmit: (count: Omit<PettyCount, 'id'>) => string | null
  onCancel: () => void
}) {
  const form = useZodForm(countSchema, { counted: '', note: '' })
  const alert = useFormAlert()
  const value = readCount(useWatch({ control: form.control, name: 'counted' }))
  const drift = (value ?? 0) - expected

  return (
    <Form
      form={form}
      onSubmit={({ counted, note }) => {
        const refused = onSubmit({
          d: now(),
          by: countedBy,
          counted,
          note: note || (counted === expected ? 'Matched.' : 'Difference not yet explained.'),
        })
        if (refused) alert.fail(refused)
      }}
    >
      <Note plain size="body">
        Count the cash physically, then type what is actually there.{' '}
        <b>Do not look at the ledger figure first</b> — a count that starts from the expected number
        is not a count.
      </Note>

      <Field label="Counted" name="counted">
        <Input field mono id="ct-a" type="number" min={0} placeholder="0" autoComplete="off" />
      </Field>

      <Field label="Note" name="note">
        <Input field id="ct-n" placeholder="Anything worth recording" autoComplete="off" />
      </Field>

      {value !== null ? (
        drift === 0 ? (
          <Banner kind="v" icon="✓" margin={0}>
            Matches the ledger exactly at {inr(expected)}.
          </Banner>
        ) : (
          <Banner kind="d" icon="⚑" margin={0}>
            <b>
              {drift > 0 ? 'Over' : 'Short'} by {inr(Math.abs(drift))}
            </b>{' '}
            — the ledger says {inr(expected)}, you counted {inr(value)}. Record it as counted.
            Correcting the count to match the book is how a discrepancy becomes permanent.
          </Banner>
        )
      ) : null}

      <FormAlert alert={alert} margin="10px 0 0" />

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit disabled={value === null || value < 0} why="Enter the amount counted. It cannot be below zero.">
          Record the count
        </Btn>
      </FormActions>
    </Form>
  )
}
