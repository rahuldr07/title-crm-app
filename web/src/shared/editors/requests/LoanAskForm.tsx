import { useState, type ReactNode } from 'react'
import { useWatch } from 'react-hook-form'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { blockedBy } from '@/shared/lib/buttonProps'
import { useSession } from '@/domain/auth/SessionProvider'
import { inr, inr2 } from '@/domain/company/money'
import { LOAN_POLICY, policyCheck } from '@/domain/loans/loans'
import { requestLoan, useLoans } from '@/domain/loans/loanStore'
import { loanRefusal, useLoansBook } from '@/domain/loans/loansBook'
import { money, termsBody, termsProblem } from '@/domain/loans/loans.map'
import { useLoanPreview, useLoanWrites, useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { payslipOf } from '@/domain/payroll/payroll'
import { structureOf } from '@/domain/payroll/structure'
import { PAYMONTHS } from '@/data/hrms'
import type { LoanKind } from '@/data/types'
import { AskResult } from './LeaveSummary'
import { loanSchema } from './loanSchema'

interface Props {
  kind?: LoanKind
  cancelLabel?: string
  sendLabel?: string
  onDone: (loanId: string) => void
  onCancel: () => void
}

const KINDS: [LoanKind, string][] = [
  ['loan', 'Staff loan'],
  ['advance', 'Salary advance'],
]

const resultText = (amount: number, instalment: number, show: (n: number) => string): string => {
  if (!(amount > 0) || !(instalment > 0)) return 'Type the amount and the monthly instalment.'
  const n = Math.ceil(amount / instalment)
  return `${show(amount)} · back in ${n} monthly instalment${n === 1 ? '' : 's'} of ${show(Math.min(amount, instalment))}`
}

function Buttons({ cancelLabel = 'Cancel', onCancel, send }: { cancelLabel: string | undefined; onCancel: () => void; send: ReactNode }) {
  return (
    <FormActions>
      <Btn variant="outline" onClick={onCancel}>
        {cancelLabel}
      </Btn>
      {send}
    </FormActions>
  )
}

function SeedAsk({ kind: fixed, cancelLabel, sendLabel = 'Send request', onDone, onCancel }: Props) {
  const { me } = useSession()
  const { loans } = useLoans()
  const latestMonth = PAYMONTHS[PAYMONTHS.length - 1]
  const monthlyGross = structureOf(me).gross
  const monthlyNet = latestMonth ? payslipOf(me, latestMonth).net : monthlyGross
  const existing = loans.filter((l) => l.who === me.id)
  const policyOf = (kind: LoanKind, amount: number) => policyCheck(kind, amount, monthlyGross, monthlyNet, existing)

  const form = useZodForm(loanSchema(policyOf), { kind: fixed ?? 'loan', amt: '', emi: '', note: '' })
  const alert = useFormAlert()
  const [kind, amt, emi] = useWatch({ control: form.control, name: ['kind', 'amt', 'emi'] })
  const amount = Number(amt)
  const policy = amt && amount > 0 ? policyOf(kind, amount) : policyOf(kind, 0)

  return (
    <Form
      form={form}
      onSubmit={({ kind, amt, emi, note }) => {
        const asked = requestLoan(me, { who: me.id, kind, amt, emi, note })
        if (!asked.ok) return alert.fail(asked.why)
        onDone(asked.loan.id)
      }}
    >
      <Fields>
        {fixed ? null : (
          <Field label="Type" name="kind">
            <Select field id="ln-kind" options={KINDS} />
          </Field>
        )}
        <Field
          label="Amount"
          name="amt"
          hint={`Up to ${inr(kind === 'advance' ? Math.floor((monthlyNet * LOAN_POLICY.advancePctOfNet) / 100) : monthlyGross * LOAN_POLICY.loanMultipleOfGross)} (${kind === 'advance' ? `${LOAN_POLICY.advancePctOfNet}% of your monthly net` : `${LOAN_POLICY.loanMultipleOfGross}× your monthly gross`})`}
        >
          <Input field id="ln-amt" type="number" min={0} prefix="₹" />
        </Field>
        <Field label="Monthly instalment" name="emi" hint="The last one is adjusted so it never overshoots the balance.">
          <Input field id="ln-emi" type="number" min={0} prefix="₹" />
        </Field>
        <Field label="What it is for" name="note" wide>
          <Textarea field id="ln-note" rows={2} placeholder="For example medical expenses, a family event, home repairs" />
        </Field>
      </Fields>
      <Note top={10}>One loan and one advance at a time.</Note>
      {!policy.ok && !form.formState.errors.amt ? (
        <Banner tone="danger" top={12}>
          {policy.reason}
        </Banner>
      ) : null}
      <FormAlert alert={alert} top={12} />
      <AskResult>{resultText(amount, Number(emi), inr)}</AskResult>
      <Buttons cancelLabel={cancelLabel} onCancel={onCancel} send={<Btn submit>{sendLabel}</Btn>} />
    </Form>
  )
}

function ServerAsk({ kind: fixed, cancelLabel, sendLabel = 'Send request', onDone, onCancel }: Props) {
  const book = useLoansBook()
  const writes = useLoanWrites()
  const busy = useLoanWritesPending()
  const [kind, setKind] = useState<LoanKind>(fixed ?? 'loan')
  const [amount, setAmount] = useState('')
  const [emi, setEmi] = useState('')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const problem = termsProblem({ amount, emi })
  const preview = useLoanPreview(problem ? null : termsBody(kind, amount, emi))
  const p = preview.data
  const refusal = loanRefusal(book, 'Asking for a loan', 'request')
  const notAllowed = p && !p.allowed && (p.problems[0]?.detail || 'The server will not take this request as it stands.')

  const send = async () => {
    if (refusal) return setFault(refusal)
    if (problem) return setFault(problem)
    if (notAllowed) return setFault(notAllowed)
    const out = await writes.request({ ...termsBody(kind, amount, emi), note: note.trim() })
    if (out.error || !out.value) return setFault(out.error ?? 'The server did not confirm the request.')
    onDone(out.value.id)
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <Fields>
        {fixed ? null : (
          <Field label="Type">
            <Select label="Type" value={kind} onChange={setKind} options={KINDS} />
          </Field>
        )}
        <Field label="Amount" hint={p ? `The most the server allows is ${inr2(money(p.limit.limit))}, on a monthly pay of ${inr2(money(p.limit.monthly_pay))}.` : 'Enter the amount and the instalment to see the limit.'}>
          <Input label="Amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="Monthly instalment">
          <Input label="Monthly instalment" type="number" min={0} value={emi} onChange={(e) => setEmi(e.target.value)} />
        </Field>
        <Field label="What it is for" wide>
          <Textarea label="What it is for" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Fields>
      {p ? (
        <Note top={10}>
          {p.months} instalment{p.months === 1 ? '' : 's'}, perquisite {inr2(money(p.perquisite_total))}.{p.limit.annual_ctc_known ? '' : ' No salary is on record yet, so the limit cannot be worked out.'}
        </Note>
      ) : null}
      {preview.isError ? <Note top={10}>The server could not check this request yet. You can still send it and it will be checked then.</Note> : null}
      {p && !p.allowed ? (
        <Banner tone="danger" top={12}>
          {p.problems.map((x) => x.detail).join(' ')}
        </Banner>
      ) : null}
      {fault ? (
        <div role="alert">
          <Banner tone="danger" top={12}>
            {fault}
          </Banner>
        </div>
      ) : null}
      <AskResult>{resultText(Number(amount), Number(emi), inr2)}</AskResult>
      <Buttons
        cancelLabel={cancelLabel}
        onCancel={onCancel}
        send={
          <Btn submit busy={busy} {...blockedBy(notAllowed)}>
            {sendLabel}
          </Btn>
        }
      />
    </form>
  )
}

export function LoanAskForm(props: Props) {
  return useLoansBook().server ? <ServerAsk {...props} /> : <SeedAsk {...props} />
}
