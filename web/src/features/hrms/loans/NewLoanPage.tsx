import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLoansBook } from '@/domain/loans/loansBook'
import { ServerNewLoan } from './server/LoanTerms'
import { useWatch } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Field, Fields, Form, FormAlert, SaveState } from '@/shared/ui/Form'
import { TZ2 } from '@/shared/lib/format'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Banner } from '@/shared/ui/Banner'
import { Input, Select, Textarea } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { LOAN_POLICY, policyCheck } from '@/domain/loans/loans'
import { payslipOf } from '@/domain/payroll/payroll'
import { structureOf } from '@/domain/payroll/structure'
import { inr } from '@/domain/company/money'
import { useGo } from '@/shared/hooks/useGo'
import { PAYMONTHS } from '@/data/hrms'
import { requestLoan, useLoans } from '@/domain/loans/loanStore'
import type { LoanKind } from '@/data/types'
import { Inline, Note } from '@/shared/ui/Layout'
import { loanSchema } from './loanSchema'

function NewLoan() {
  const go = useGo()
  const { me } = useSession()
  const { toast } = useUi()
  const { loans } = useLoans()

  const latestMonth = PAYMONTHS[PAYMONTHS.length - 1]
  const monthlyGross = structureOf(me).gross
  const monthlyNet = latestMonth ? payslipOf(me, latestMonth).net : monthlyGross
  const existing = loans.filter((l) => l.who === me.id)
  const policyOf = (kind: LoanKind, amount: number) => policyCheck(kind, amount, monthlyGross, monthlyNet, existing)

  const form = useZodForm(loanSchema(policyOf), { kind: 'loan', amt: '', emi: '', note: '' })
  const alert = useFormAlert()
  const [kind, amt, emi] = useWatch({ control: form.control, name: ['kind', 'amt', 'emi'] })

  const amount = Number(amt)
  const instalment = Number(emi)
  const policy = amt && amount > 0 ? policyOf(kind, amount) : { ok: true as const }

  const submit = ({ kind, amt, emi, note }: { kind: LoanKind; amt: number; emi: number; note: string }) => {
    const asked = requestLoan(me, { who: me.id, kind, amt, emi, note })
    if (!asked.ok) return alert.fail(asked.why)
    toast({ title: 'Request sent', rec: kind === 'loan' ? 'Staff loan' : 'Salary advance', text: 'It goes to whoever decides it.' })
    go({ to: '/me/pay/loans/$loanId', params: { loanId: asked.loan.id } })
  }

  const instalments = amount > 0 && instalment > 0 ? Math.ceil(amount / instalment) : null

  return (
    <>
      <PageHead
        band
        parent={{ to: '/me/pay', search: { part: 'loans' }, label: 'Loans & advances' }}
        title="New request"
      />

      <Form form={form} onSubmit={submit}>
        <div className="grid items-start gap-5 min-[1081px]:grid-cols-[minmax(0,1fr)_320px]">
          <div>
            <Card padded>
              <Label>What you need</Label>
              <Fields>
                <Field label="Type" name="kind">
                  <Select
                    field
                    id="ln-kind"
                    options={[
                      ['loan', 'Staff loan'],
                      ['advance', 'Salary advance'],
                    ]}
                  />
                </Field>
                <Field
                  label="Amount"
                  name="amt"
                  hint={`Up to ${inr(kind === 'advance' ? Math.floor((monthlyNet * LOAN_POLICY.advancePctOfNet) / 100) : monthlyGross * LOAN_POLICY.loanMultipleOfGross)} (${kind === 'advance' ? `${LOAN_POLICY.advancePctOfNet}% of your monthly net` : `${LOAN_POLICY.loanMultipleOfGross}× your monthly gross`})`}
                >
                  <Input field id="ln-amt" type="number" min={0} prefix="₹" />
                </Field>
                <Field label="Monthly instalment (EMI)" name="emi">
                  <Input field id="ln-emi" type="number" min={0} prefix="₹" />
                </Field>
              </Fields>
              {instalments ? (
                <Note top={10}>
                  {instalments} instalment{instalments === 1 ? '' : 's'}, the last one adjusted so it never
                  overshoots the balance.
                </Note>
              ) : null}
            </Card>

            <Card padded top={16}>
              <Field label="What it's for" name="note">
                <Textarea field id="ln-note" placeholder="e.g. Medical expenses, a family event, home repairs" />
              </Field>
            </Card>
          </div>

          <aside>
            <Card padded className="sticky top-19">
              <Label>Your numbers</Label>
              <div className="grid gap-2 mt-2.5 text-13">
                <Inline align={false} justify="space-between">
                  <span>Monthly gross</span>
                  <b className="font-mono tabular-nums">{inr(monthlyGross)}</b>
                </Inline>
                <Inline align={false} justify="space-between">
                  <span>Monthly net</span>
                  <b className="font-mono tabular-nums">{inr(monthlyNet)}</b>
                </Inline>
              </div>

              <div className="mt-5">
                <Label>Policy</Label>
              </div>
              <div className="grid gap-1.5 mt-2 text-13">
                <div>Advance ≤ {LOAN_POLICY.advancePctOfNet}% of monthly net</div>
                <div>Loan ≤ {LOAN_POLICY.loanMultipleOfGross}× monthly gross</div>
                <div>One loan and one advance at a time</div>
              </div>

              {!policy.ok && !form.formState.errors.amt ? (
                <Banner tone="danger" top={16}>
                  {policy.reason}
                </Banner>
              ) : null}
              <FormAlert alert={alert} top={16} />

              <Btn submit className="w-full mt-4.5" onMouseDown={(e) => e.preventDefault()}>
                Send request
              </Btn>
              <Btn variant="outline" className="w-full mt-2" onClick={() => go({ to: '/me/pay', search: { part: 'loans' } })}>
                Cancel
              </Btn>
            </Card>
          </aside>
        </div>
        <SaveState zone={TZ2} />
      </Form>
    </>
  )
}

export default function NewLoanRoute() {
  const book = useLoansBook()
  return <ServerScreen title="New request" needs={['loans.request']} connected={book.server} server={<ServerNewLoan />} seed={<NewLoan />} />
}
