import { PAYMONTHS } from '@/data/hrms'
import { useSession } from '@/domain/auth/SessionProvider'
import { inr } from '@/domain/company/money'
import { LOAN_POLICY, scheduleFor } from '@/domain/loans/loans'
import { useLoans } from '@/domain/loans/loanStore'
import { claimMonth, fileClaim, useClaims } from '@/domain/payroll/claims'
import { useOvertime } from '@/domain/payroll/overtime'
import { otMinsFor, payslipOf, ytd } from '@/domain/payroll/payroll'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { attendanceOf, useRuns } from '@/domain/payroll/payruns'
import { useGo } from '@/shared/hooks/useGo'
import { usePayslipDownloads } from '@/shared/hooks/usePayslipDownloads'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { RequestCard } from '@/shared/ui/RequestCard'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useUi } from '@/shared/ui/UiProvider'
import { ComingNext } from './ComingNext'
import { LatestPay } from './LatestPay'
import { LoanPanel, MyLoans, useAskLoan } from './MyLoans'
import { ServerMyPay } from './ServerMyPay'
import { ClaimForm } from './forms/ClaimForm'
import { CLAIM_STATUS, comingNext, loanKind, seedLoanView } from './myPay'

function SeedMyPay() {
  const { me } = useSession()
  const go = useGo()
  const { openModal, closeModal, toast } = useUi()
  const download = usePayslipDownloads()
  const runs = useRuns()
  const overtime = useOvertime()
  const claims = useClaims().filter((c) => c.who === me.id)
  const { loans, payments } = useLoans()
  const ask = useAskLoan(!!me.ctc)

  if (!me.ctc) {
    return (
      <>
        <PageHead title="My pay" />
        <Card padded className="max-w-140">
          <Note size="body" margin={0}>
            There is no salary on your record yet, so no payslip has been produced. Whoever runs payroll can set it.
          </Note>
        </Card>
      </>
    )
  }

  const published = PAYMONTHS.filter((m) => runs[m]?.published).reverse()
  const pending = PAYMONTHS.filter((m) => !runs[m]?.published)
  const newest = published[0]
  const latest = newest ? payslipOf(me, newest) : null
  const year = newest ? ytd(me, newest, published) : null
  const month = claimMonth()
  const openPayslip = (m: string) => go({ to: '/payslips/$personId', params: { personId: me.id }, search: { m } })

  const mine = loans.filter((l) => l.who === me.id)
  const live = mine.filter((l) => l.st === 'requested' || l.st === 'active' || l.st === 'paused')
  const lastMonth = PAYMONTHS.at(-1)
  const limit = Math.floor(((lastMonth ? payslipOf(me, lastMonth).net : 0) * LOAN_POLICY.advancePctOfNet) / 100)
  const coming = comingNext({
    month,
    overtimeMins: otMinsFor(me.id, month, overtime),
    claims,
    instalments: payslipOf(me, month).loanDeds.map((d) => {
      const schedule = scheduleFor(d.loan, payments)
      const row = schedule.find((r) => r.mn === month) ?? schedule.find((r) => r.status === 'due')
      return { label: `${loanKind(d.loan.kind)} instalment${row ? ` ${row.seq} of ${schedule.length}` : ''}`, amount: d.amount }
    }),
    unpaidDays: attendanceOf(month, me)?.lop ?? 0,
  })

  const claim = () =>
    openModal({
      title: 'File a claim',
      body: (
        <ClaimForm
          month={month}
          onCancel={closeModal}
          onSubmit={(what, amt) => {
            const { refused } = fileClaim(me, me.id, { what, amt })
            if (refused) return refused
            closeModal()
            toast({ title: 'Claim sent', rec: what, text: `Paid with ${month} once approved.` })
            return null
          }}
        />
      ),
    })

  return (
    <>
      <PageHead
        title="My pay"
        sub="Only you, Payroll and the admin see this page."
        actions={<Btn onClick={claim}>File a claim</Btn>}
        more={[{ label: 'Ask for a loan', refused: live.some((l) => l.kind === 'loan') ? 'You already have a staff loan open — one at a time.' : null, onSelect: () => ask('loan') }]}
      />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
          {latest && newest ? (
            <LatestPay month={newest} net={inr(latest.net)} gross={inr(latest.gross)} deductions={inr(latest.totalDed)} unpaidDays={latest.a.lop} onOpen={() => openPayslip(newest)} />
          ) : null}
          <ComingNext month={month} rows={coming} show={inr} />
          <section aria-labelledby="my-payslips">
            <SectionHead id="my-payslips">Payslips</SectionHead>
            <DataTable
              noun="payslips"
              min={560}
              mobile="cards"
              cols={[
                { l: 'Month', w: 150, f: 0, card: 'primary' },
                { l: 'Earned', w: 120, f: 0, num: true, card: 'hide' },
                { l: 'Taken off', w: 120, f: 0, num: true, card: 'secondary' },
                { l: 'Net pay', w: 120, f: 0, num: true, card: 'secondary' },
                { l: '', sort: false, pin: 'end' },
              ]}
              rows={published.map((m) => {
                const s = payslipOf(me, m)
                return {
                  id: m,
                  onClick: () => openPayslip(m),
                  label: `Open the ${m} payslip`,
                  c: [
                    { v: m, sort: PAYMONTHS.indexOf(m), s: s.a.lop ? `${s.a.lop} unpaid day${s.a.lop === 1 ? '' : 's'}` : null },
                    { v: inr(s.gross), mono: true, sort: s.gross },
                    { v: inr(s.totalDed), mono: true, sort: s.totalDed },
                    { v: inr(s.net), mono: true, sort: s.net },
                    {
                      raw: (
                        <Btn variant="outline" size="sm" aria-label={`Download the ${m} payslip`} onClick={() => download.payslip(me, m)}>
                          Download
                        </Btn>
                      ),
                    },
                  ],
                }
              })}
              emptyText="Nothing published yet. A payslip appears here once payroll for its month is published."
            />
            {year ? (
              <Note top={10}>
                This year: {inr(year.net)} received, {inr(year.ded)} deducted, of which {inr(year.tds)} tax.
              </Note>
            ) : null}
            {pending.length ? (
              <Note top={year ? 4 : 10}>
                {pending.join(', ')} {pending.length === 1 ? 'is' : 'are'} not published yet. A payslip appears here once payroll publishes its month.
              </Note>
            ) : null}
          </section>
          <section aria-labelledby="my-claims">
            <SectionHead id="my-claims">Claims</SectionHead>
            {claims.length ? (
              <div className="grid gap-2">
                {claims.map((c) => (
                  <RequestCard key={c.id} kind={c.what} status={CLAIM_STATUS[c.st]} fact={`${inr(c.amt)} · ${c.mn} payslip`} />
                ))}
              </div>
            ) : (
              <Card>
                <Empty>No claims yet. Spent your own money on company work? File a claim and it is paid back with your salary.</Empty>
              </Card>
            )}
          </section>
        </div>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
          <MyLoans
            waiting={mine.filter((l) => l.st === 'requested').map((l) => ({ id: l.id, kind: loanKind(l.kind), fact: `${inr(l.amt)} · ${inr(l.emi)} a month` }))}
            advance={live.some((l) => l.kind === 'advance') ? null : { text: `You have no advance open. You can ask for up to ${inr(limit)}.`, refused: null, ask: () => ask('advance') }}
          >
            {mine
              .filter((l) => l.st === 'active' || l.st === 'paused')
              .map((l) => (
                <LoanPanel key={l.id} loan={seedLoanView(l, payments)} />
              ))}
          </MyLoans>
        </div>
      </div>
    </>
  )
}

export default function MyPayPage() {
  const book = usePayrollBook()
  return <ServerScreen title="My pay" needs={['payslips.own']} connected={book.server} server={<ServerMyPay />} seed={<SeedMyPay />} />
}
