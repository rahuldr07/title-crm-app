import { Btn } from '@/shared/ui/Button'
import { Field, Form, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Input } from '@/shared/ui/Controls'
import type { PayTotals } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { Note } from '@/shared/ui/Layout'
import { approveSchema } from './approveSchema'

export function ApproveForm({
  expected,
  totals,
  onApprove,
  onCancel,
}: {
  expected: string
  totals: PayTotals
  onApprove: () => string | null
  onCancel: () => void
}) {
  const form = useZodForm(approveSchema(expected), { name: '' })
  const alert = useFormAlert()

  return (
    <Form
      form={form}
      onSubmit={() => {
        const refused = onApprove()
        if (refused) alert.fail(refused)
      }}
    >
      <div className="bnr d mt-0 mb-3 mx-0">
        <span className="bi">⚑</span>
        <div>
          <div className="bt">After this the month is closed to edits</div>
          {totals.list.length} people, {inr(totals.net)} net. Reopening an approved month should need a
          reason and leave a trace — which is why it is not simply a button.
        </div>
      </div>
      {totals.lop.length ? (
        <Note plain size="body">
          <b>{totals.lop.length}</b> {totals.lop.length === 1 ? 'person has' : 'people have'} unpaid days.
          Confirm those are right — this is the last easy moment.
        </Note>
      ) : null}
      <Field label="Type your name to approve" name="name">
        <Input field id="apName" placeholder={expected} />
      </Field>
      <FormAlert alert={alert} margin={0} />
      <div className="mf mt-4" onMouseDown={(e) => e.preventDefault()}>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Approve</Btn>
      </div>
    </Form>
  )
}
