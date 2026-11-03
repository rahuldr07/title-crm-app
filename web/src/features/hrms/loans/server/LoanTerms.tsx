import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { Field, Fields } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { inr2 } from '@/domain/company/money'
import { useLoansBook, loanRefusal } from '@/domain/loans/loansBook'
import { useLoanPreview, useLoanWrites, useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { KIND_LABEL, money, termsBody, termsProblem } from '@/domain/loans/loans.map'
import type { LoanKindCode } from '@/domain/loans/loans.api'
import { blockedBy } from '@/shared/lib/buttonProps'

export function ServerNewLoan() {
  const go = useGo()
  const { toast } = useUi()
  const book = useLoansBook()
  const writes = useLoanWrites()
  const busy = useLoanWritesPending()
  const [kind, setKind] = useState<LoanKindCode>('loan')
  const [amount, setAmount] = useState('')
  const [emi, setEmi] = useState('')
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const problem = termsProblem({ amount, emi })
  const preview = useLoanPreview(problem ? null : termsBody(kind, amount, emi))
  const p = preview.data
  const refusal = loanRefusal(book, 'Asking for a loan', 'request')

  const send = async () => {
    if (refusal) return setFault(refusal)
    if (problem) return setFault(problem)
    if (p && !p.allowed) return setFault(p.problems[0]?.detail || 'The server will not take this request as it stands.')
    const out = await writes.request({ ...termsBody(kind, amount, emi), note: note.trim() })
    if (out.error || !out.value) return setFault(out.error ?? 'The server did not confirm the request.')
    toast({ title: 'Request sent', rec: KIND_LABEL[kind], text: 'It goes to whoever decides it.' })
    go({ to: '/loans/$loanId', params: { loanId: out.value.id } })
  }

  return (
    <>
      <PageHead parent={{ to: '/loans', label: 'Loans & advances' }} title="New request" sub="Checked against policy by the server before it goes to whoever decides it." />
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void send()
        }}
      >
        <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <Card padded>
              <Label>What you need</Label>
              <Fields>
                <Field label="Type">
                  <Select label="Type" value={kind} onChange={setKind} options={[['loan', 'Staff loan'], ['advance', 'Salary advance']]} />
                </Field>
                <Field label="Amount">
                  <Input label="Amount" type="number" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} />
                </Field>
                <Field label="Monthly instalment (EMI)">
                  <Input label="Monthly instalment (EMI)" type="number" min={0} value={emi} onChange={(e) => setEmi(e.target.value)} />
                </Field>
                <Field label="What it's for" wide>
                  <Textarea label="What it's for" value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
              </Fields>
              {preview.isError ? <Note top={10}>The server could not check this request yet. You can still send it and it will be checked then.</Note> : null}
            </Card>
          </div>
          <aside>
            <Card padded>
              <Label>Your limit</Label>
              {p ? (
                <div className="grid gap-2 mt-2.5 text-small">
                  <div>Monthly pay: <b className="font-mono tabular-nums">{inr2(money(p.limit.monthly_pay))}</b></div>
                  <div>Most the server allows: <b className="font-mono tabular-nums">{inr2(money(p.limit.limit))}</b></div>
                  <div>{p.months} instalment{p.months === 1 ? '' : 's'}, perquisite {inr2(money(p.perquisite_total))}</div>
                  {!p.limit.annual_ctc_known ? <div>No salary is on record yet, so the limit cannot be worked out.</div> : null}
                </div>
              ) : (
                <Note top={8}>Enter the amount and the instalment to see the limit.</Note>
              )}
              {p && !p.allowed ? (
                <Banner tone="danger" top={16}>
                  {p.problems.map((x) => x.detail).join(' ')}
                </Banner>
              ) : null}
              <Btn submit className="w-full mt-4" busy={busy} {...blockedBy(p && !p.allowed && (p.problems[0]?.detail || 'The server will not take this request as it stands.'))}>
                Send request
              </Btn>
              <Btn variant="outline" className="w-full mt-2" onClick={() => go({ to: '/loans' })}>
                Cancel
              </Btn>
            </Card>
          </aside>
        </div>
      </form>
    </>
  )
}
