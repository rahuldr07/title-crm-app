import { PAYMONTHS } from '@/data/hrms'
import { useVariant } from '@/shared/lib/appearance'
import { BestPerformer } from '@/shared/ui/BestPerformer'
import { useSession } from '@/domain/auth/SessionProvider'
import { OWNER_ROLE } from '@/domain/auth/permissions'
import { useStaff } from '@/domain/people/roster'
import { fyOfPayMonth } from '@/domain/payroll/fiscalYear'
import { cn } from '@/shared/lib/cn'
import { parseDate, usDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import { advanceLimit, scheduleFor } from '@/domain/loans/loans'
import { useLoans } from '@/domain/loans/loanStore'
import { claimMonth, fileClaim, useClaims } from '@/domain/payroll/claims'
import { useOvertime } from '@/domain/payroll/overtime'
import { monthlyNetOf, otMinsFor, payslipOf, ytd } from '@/domain/payroll/payroll'
import { PAY_WORDS } from '@/domain/payroll/payWords'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { attendanceOf, useRuns } from '@/domain/payroll/payruns'
import { useGo } from '@/shared/hooks/useGo'
import { useOpenFromSearch } from '@/shared/hooks/useOpenFromSearch'
import { useSearch } from '@tanstack/react-router'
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
import { AdvanceRow, LoanPanel, MyLoans, useAskLoan } from './MyLoans'
import { ServerMyPay } from './ServerMyPay'
import { ClaimForm } from './forms/ClaimForm'
import { CLAIM_STATUS, comingNext, loanKind, payFigures, seedLoanView, shownPay } from './myPay'

function ClaimFromSearch({ open }: { open: () => void }) {
  const go = useGo()
  const raw = useSearch({ from: '/me/pay' }).ask
  useOpenFromSearch(raw === 'claim' ? true : undefined, raw, open, () => go({ to: '/me/pay', search: {}, replace: true }))
  return null
}

const mono = (text: string) => <span className="font-mono tabular-nums">{text}</span>

function SeedMyPay() {
  const reference = useVariant() === 'reference'
  const { me } = useSession()
  const go = useGo()
  const { openModal, closeModal, toast } = useUi()
  const download = usePayslipDownloads()
  const runs = useRuns()
  const overtime = useOvertime()
  const claims = useClaims().filter((c) => c.who === me.id)
  const { loans, payments } = useLoans()
  const staff = useStaff()
  const owner = staff.find((s) => s.r === OWNER_ROLE && s.active !== false && s.id !== me.id)?.n ?? null
  const ask = useAskLoan(!!me.ctc, owner ? `Send to ${owner}` : 'Send')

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
  const slips = published.map((m) => payslipOf(me, m))
  const sum = (k: 'gross' | 'totalDed' | 'claims' | 'net') => inr(slips.reduce((a, s) => a + s[k], 0))
  const claimed = slips.some((s) => s.claims > 0)
  const month = claimMonth()
  const openPayslip = (m: string) => go({ to: '/payslips/$personId', params: { personId: me.id }, search: { m } })

  const mine = loans.filter((l) => l.who === me.id)
  const live = mine.filter((l) => l.st === 'requested' || l.st === 'active' || l.st === 'paused')
  const coming = comingNext({
    month,
    overtimeMins: otMinsFor(me.id, month, overtime),
    claims: [],
    instalments: payslipOf(me, month).loanDeds.map((d) => {
      const schedule = scheduleFor(d.loan, payments)
      const row = schedule.find((r) => r.mn === month) ?? schedule.find((r) => r.status === 'due')
      return { label: `${loanKind(d.loan.kind)} instalment${row ? ` ${row.seq} of ${schedule.length}` : ''}`, amount: d.amount }
    }),
    unpaidDays: attendanceOf(month, me)?.lop ?? 0,
  })

  const waitingLoans = mine.filter((l) => l.st === 'requested').map((l) => ({ id: l.id, kind: loanKind(l.kind), fact: `${inr(l.amt)} · ${inr(l.emi)} a month` }))
  const loanCards = mine.filter((l) => l.st === 'active' || l.st === 'paused').map((l) => <LoanPanel key={l.id} loan={seedLoanView(l, payments)} />)
  const claim = (): void =>
    openModal({
      title: 'File a claim',
      body: (
        <ClaimForm
          month={month}
          approver={owner}
          onCancel={closeModal}
          onSubmit={({ what, amt, day, order, receipt }) => {
            const { refused } = fileClaim(me, me.id, { what, amt, day: usDate(parseDate(day)), order, receipt })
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
      <ClaimFromSearch open={claim} />
      <PageHead
        title="My pay"
        sub={reference ? 'View salary payments, payslips and expense claims.' : 'Only you, Payroll and the admin see this page.'}
        actions={<Btn onClick={claim}>File a claim</Btn>}
        more={[{ label: 'Ask for a loan', refused: live.some((l) => l.kind === 'loan') ? 'You already have a staff loan open. One at a time.' : null, onSelect: () => ask('loan') }]}
      />
      <div className={cn('grid grid-cols-[minmax(0,1fr)] items-start gap-(--stack)', (loanCards.length || waitingLoans.length) && 'min-[1080px]:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]')}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
          {latest && newest ? (
            <LatestPay month={newest} {...shownPay(payFigures({ gross: latest.gross, taken: latest.totalDed, claims: latest.claims, net: latest.net }), inr)} unpaidDays={latest.a.lop} onOpen={() => openPayslip(newest)} />
          ) : null}
          <BestPerformer />
          <ComingNext month={month} rows={coming} show={inr} before={pending.filter((m) => m !== month).map((m) => `${m} is still with payroll`).join(' · ') || undefined} />
          <section aria-labelledby="my-payslips">
            <SectionHead id="my-payslips">{reference ? 'Payslip history' : 'Payslips'}</SectionHead>
            <DataTable
              noun="payslips"
              min={560}
              mobile="cards"
              cols={[
                { l: 'Month', w: 150, f: 0, card: 'primary' },
                { l: reference ? 'Gross earnings' : 'Earned', w: 120, f: 0, num: true, card: 'hide' },
                { l: reference ? 'Deductions' : 'Taken off', w: 120, f: 0, num: true, card: 'secondary' },
                ...(claimed ? [{ l: PAY_WORDS.claims, w: 120, f: 0, num: true, card: 'hide' as const }] : []),
                { l: PAY_WORDS.paid, w: 140, f: 0, num: true, card: 'secondary' },
                { l: reference ? 'Actions' : '', sort: false, pin: 'end' },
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
                    ...(claimed ? [{ v: inr(s.claims), mono: true, sort: s.claims }] : []),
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
              footer={[reference ? `Total · ${slips.length === 1 ? '1 month' : `${slips.length} months`}` : `Total of ${slips.length === 1 ? 'this month' : `these ${slips.length} months`}`, mono(sum('gross')), mono(sum('totalDed')), ...(claimed ? [mono(sum('claims'))] : []), mono(sum('net')), '']}
              emptyText="Nothing published yet. A payslip appears here once payroll for its month is published."
            />
            {year && newest ? (
              <Note top={10}>
                {fyOfPayMonth(newest)} (April to March) so far: {inr(year.net)} paid to account{reference ? ' · ' : ', and '}{inr(year.tds)} tax {reference ? 'deducted' : 'taken off'}.
              </Note>
            ) : null}
          </section>
          <section aria-labelledby="my-claims">
            <SectionHead id="my-claims">Claims</SectionHead>
            {claims.length ? (
              <div className="grid gap-2">
                {claims.map((c) => (
                  <RequestCard key={c.id} kind={c.what} status={CLAIM_STATUS[c.st]} fact={[inr(c.amt), c.st === 'rejected' ? null : `${c.mn} payslip`, c.order ?? null].filter(Boolean).join(' · ')} />
                ))}
              </div>
            ) : (
              <Card>
                <Empty>No claims yet. Spent your own money on company work? File a claim and it is paid back with your salary.</Empty>
              </Card>
            )}
          </section>
          {live.some((l) => l.kind === 'advance') ? null : <AdvanceRow limit={inr(advanceLimit(monthlyNetOf(me)))} refused={null} ask={() => ask('advance')} />}
        </div>
        {loanCards.length || waitingLoans.length ? (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-(--stack)">
            <MyLoans waiting={waitingLoans}>{loanCards}</MyLoans>
          </div>
        ) : null}
      </div>
    </>
  )
}

export default function MyPayPage() {
  const book = usePayrollBook()
  return <ServerScreen title="My pay" needs={['payslips.own']} connected={book.server} server={<ServerMyPay />} seed={<SeedMyPay />} />
}
