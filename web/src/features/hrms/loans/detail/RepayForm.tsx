import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Input } from '@/shared/ui/Controls'
import { Field, FormActions } from '@/shared/ui/Form'
import { Fault } from '@/shared/ui/Fault'
import { inr } from '@/domain/company/money'

export function RepayForm({ left, onSave, onCancel }: { left: number; onSave: (amt: number) => string | null; onCancel: () => void }) {
  const [amt, setAmt] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        setFault(onSave(Number(amt.replace(/,/g, ''))))
      }}
    >
      <Fault text={fault} />
      <Field label="Amount repaid" hint={`Paid in cash or by transfer, outside payroll. Up to ${inr(left)} is left.`}>
        <Input field mono inputMode="decimal" prefix="₹" value={amt} onChange={(e) => setAmt(e.target.value)} />
      </Field>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Record repayment</Btn>
      </FormActions>
    </form>
  )
}
