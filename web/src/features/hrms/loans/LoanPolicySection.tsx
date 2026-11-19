import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { KeyValues } from '@/shared/ui/DetailList'
import { DraftBar } from '@/shared/ui/DraftBar'
import { Field, Fields } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'
import { useServerDraft } from '@/shared/hooks/useDraft'
import { inr2 } from '@/domain/company/money'
import { useLoansBook } from '@/domain/loans/loansBook'
import { useLoanWrites } from '@/domain/loans/useLoansServer'
import type { WireLoanSettings } from '@/domain/loans/loans.api'
import { bodyOf, draftOf, seedRows, type PolicyDraft } from './loanPolicy'

type Typed = Exclude<keyof PolicyDraft, 'benchmarkNote'>

const FIELDS: Record<'advance' | 'loan' | 'tax', [Typed, string, string][]> = {
  advance: [['advancePct', 'Most a person can ask for', '% of monthly pay']],
  loan: [
    ['loanPct', 'Most a person can ask for', '% of monthly pay'],
    ['maxMonths', 'Longest repayment', 'months'],
  ],
  tax: [
    ['benchmarkPct', 'Benchmark interest rate', '% a year'],
    ['exemptBelow', 'Exempt when the loans add up to less than', 'rupees'],
  ],
}

function PolicyEdit({ settings }: { settings: WireLoanSettings }) {
  const writes = useLoanWrites()
  const { toast } = useUi()
  const send = async (d: PolicyDraft) => {
    const body = bodyOf(d)
    return typeof body === 'string' ? body : (await writes.settings(body)).error
  }
  const draft = useServerDraft(draftOf(settings), send, () => toast({ title: 'Loan and advance policy saved', rec: 'Loan policy' }))
  const fields = (rows: [Typed, string, string][]) => (
    <Card padded>
      <Fields>
        {rows.map(([k, label, unit]) => (
          <Field key={k} label={label}>
            <Inline gap={8}>
              <Input field mono inputMode="decimal" className={k === 'exemptBelow' ? 'w-36' : 'w-24'} value={draft.value[k]} onChange={(e) => draft.set(k, e.target.value)} />
              <span className="text-13">{unit}</span>
            </Inline>
          </Field>
        ))}
      </Fields>
    </Card>
  )
  return (
    <>
      <SettingsSection title="Advance" sub="A small sum taken back from the next payslips.">
        {fields(FIELDS.advance)}
      </SettingsSection>
      <SettingsSection title="Loan" sub="A larger sum repaid by a monthly instalment.">
        {fields(FIELDS.loan)}
      </SettingsSection>
      <SettingsSection title="Tax on low-interest loans" sub="A loan below the benchmark rate is a taxable perquisite unless the loans add up to less than the exempt amount.">
        {fields(FIELDS.tax)}
        <Card padded>
          <Field label="Where the benchmark comes from" hint="Shown beside the perquisite on a request.">
            <Textarea field rows={2} value={draft.value.benchmarkNote} onChange={(e) => draft.set('benchmarkNote', e.target.value)} />
          </Field>
        </Card>
      </SettingsSection>
      <DraftBar drafts={[draft]} busy={draft.saving} />
    </>
  )
}

function PolicyRead({ settings }: { settings: WireLoanSettings }) {
  return (
    <SettingsSection title="The limits" sub="Only someone who manages loans can change these.">
      <KeyValues
        rows={[
          ['Advance, the most a person can ask for', `${settings.advance_bps_of_monthly / 100}% of monthly pay`],
          ['Loan, the most a person can ask for', `${settings.loan_bps_of_monthly / 100}% of monthly pay`],
          ['Longest repayment', `${settings.max_months} months`],
          ['Benchmark interest rate', `${settings.benchmark_bps / 100}% a year`],
          ['Exempt when the loans add up to less than', inr2(Number(settings.perquisite_exempt_below))],
          ['Where the benchmark comes from', settings.benchmark_note],
        ]}
      />
    </SettingsSection>
  )
}

function ServerPolicy() {
  const book = useLoansBook()
  const s = book.settings
  if (!s) {
    return book.unread.includes('settings') ? (
      <Banner tone="danger" margin={0}>
        The loan policy could not be read. Reload to try again.
      </Banner>
    ) : (
      <Note margin={0}>Reading the loan policy from the server.</Note>
    )
  }
  return (
    <>
      {s.saved ? null : (
        <Banner tone="info" margin={0}>
          These are the starting values. Nothing has been saved yet.
        </Banner>
      )}
      {book.caps.manage ? <PolicyEdit settings={s} /> : <PolicyRead settings={s} />}
    </>
  )
}

export default function LoanPolicySection() {
  const book = useLoansBook()
  const seed = (
    <RequireCap cap="people">
      <Banner tone="info" margin={0}>
        These limits are fixed on demo data. They can be changed once the company is on the server.
      </Banner>
      <KeyValues rows={seedRows()} />
    </RequireCap>
  )
  return <ServerScreen title="Loan and advance policy" needs={['loans.request']} connected={book.server} server={<ServerPolicy />} seed={seed} />
}
