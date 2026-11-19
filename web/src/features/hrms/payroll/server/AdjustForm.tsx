import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { moneyProblem } from '@/domain/payroll/payroll.map'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { AdjustmentKind, WireSlipSummary } from '@/domain/payroll/payroll.api'

const KINDS: [AdjustmentKind, string][] = [
  ['arrears', 'Arrears (added to earnings)'],
  ['reimbursement', 'Reimbursement (paid on top, untaxed)'],
  ['deduction', 'Deduction (taken from pay)'],
]

export function AdjustForm({ runId, people, onDone, onCancel }: { runId: string; people: WireSlipSummary[]; onDone: () => void; onCancel: () => void }) {
  const writes = usePayrollWrites()
  const [who, setWho] = useState(people[0]?.staff_member_id ?? '')
  const [kind, setKind] = useState<AdjustmentKind>('arrears')
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!who) return setFault('Choose the person.')
    if (!label.trim()) return setFault('Say what it is for.')
    const bad = moneyProblem(amount, 'The amount')
    if (bad) return setFault(bad)
    const out = await writes.adjust(runId, { staff_member_id: who, kind, label: label.trim(), amount: amount.trim() })
    if (out.error) return setFault(out.error)
    onDone()
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        <Field label="Person" wide>
          <Select field label="Person" value={who} onChange={setWho} options={people.map((p) => [p.staff_member_id, p.name] as const)} />
        </Field>
        <Field label="Kind" wide>
          <Select<AdjustmentKind> field label="Kind" value={kind} onChange={setKind} options={KINDS} />
        </Field>
        <Field label="What it is for">
          <Input field label="What it is for" value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Amount in rupees">
          <Input field label="Amount in rupees" mono value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add</Btn>
      </FormActions>
    </form>
  )
}
