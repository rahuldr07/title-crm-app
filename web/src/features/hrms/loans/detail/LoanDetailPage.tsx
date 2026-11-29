import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLoansBook } from '@/domain/loans/loansBook'
import { ServerLoanDetail } from '@/features/hrms/loans/server/ServerLoanDetail'
import { useStageName } from '@/domain/company/naming'
import { useState, type ReactNode } from 'react'
import { useParams, useSearch } from '@tanstack/react-router'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { KeyValues, Timeline, type TimelineEntry } from '@/shared/ui/DetailList'
import { NotFoundRecord } from '@/shared/ui/NotFoundRecord'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { useSession } from '@/domain/auth/SessionProvider'
import { LNKIND, LNSTATUS } from '@/data/loans'
import { whoName, useStaff, findPerson } from '@/domain/people/roster'
import { inr } from '@/domain/company/money'
import { fmtDate, fmtDT, labelOf, toIst } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { Fault } from '@/shared/ui/Fault'
import { eventLabel } from '@/domain/loans/loans.map'

const at = (d: Date) =>
  d.getHours() === 0 && d.getMinutes() === 0 ? (
    fmtDate(d)
  ) : (
    <>
      {fmtDT(toIst(d))} <Zone z="IST" />
    </>
  )
import { useGo } from '@/shared/hooks/useGo'
import { LOAN_POLICY, MANUAL, activityFor, loanProgress, policyCheck, scheduleFor } from '@/domain/loans/loans'
import { monthlyNetOf } from '@/domain/payroll/payroll'
import { structureOf } from '@/domain/payroll/structure'
import { firstPayslip } from '@/domain/approvals/approvals'
import { now } from '@/shared/lib/clock'
import { useLoanConfirm } from '@/features/hrms/loans/useLoanConfirm'
import { recordRepayment, useLoans } from '@/domain/loans/loanStore'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { Refusal } from '@/shared/lib/refusal'
import { Meter } from '@/shared/ui/Bar'
import { RepayForm } from './RepayForm'
import { instalmentStatus } from './instalment'
import { useRuns } from '@/domain/payroll/payruns'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

const TABS = ['Overview', 'Schedule', 'Activity'] as const
type Tab = (typeof TABS)[number]

const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab)

function LoanDetail() {
  const { loanId } = useParams({ from: '/me/pay/loans/$loanId' })
  const { tab: tabParam } = useSearch({ from: '/me/pay/loans/$loanId' })
  const go = useGo()
  const stageName = useStageName()
  const { me, can } = useSession()
  const { loans, payments, events } = useLoans()
  const runs = useRuns()
  const everyone = useStaff()
  const [confirm, fault] = useLoanConfirm()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()

  const [tab, setTab] = useState<Tab>(isTab(tabParam) ? tabParam : 'Overview')

  const loan = loans.find((l) => l.id === loanId)
  const canAll = can('pricing')
  const visible = loan && (loan.who === me.id || canAll)

  if (!loan || !visible) {
    return <NotFoundRecord what="loan or advance" backTo="/me/pay" backLabel="My pay" />
  }

  const person = findPerson(everyone, loan.who)
  const schedule = scheduleFor(loan, payments)
  const activity = activityFor(loan.id, events, payments)

  const timeline: TimelineEntry[] = activity.map((a, i) => ({
    id: `${a.kind}-${i}`,
    when: at(a.at),
    who: a.kind === 'event' ? whoName(a.event!.by) : a.payment!.mn === MANUAL ? 'Outside payroll' : `Payroll · ${a.payment!.mn}`,
    what:
      a.kind === 'event'
        ? `${eventLabel(a.event!.action)}${a.event!.note ? ` · ${a.event!.note}` : ''}`
        : `${inr(a.payment!.amt)} ${a.payment!.mn === MANUAL ? 'repaid' : 'recovered'}`,
  }))
  const progress = loanProgress(loan)
  const open = loan.st === 'active' || loan.st === 'paused'
  const repay = () =>
    openModal({
      title: 'Record a repayment',
      body: (
        <RepayForm
          left={progress.left}
          onCancel={closeModal}
          onSave={(amt) => {
            const refused = recordRepayment(me, loan.id, amt)
            if (refused) return refused
            closeModal()
            toast({ title: 'Repayment recorded', rec: loan.id, text: `${inr(amt)} outside payroll.` })
            return null
          }}
        />
      ),
    })
  const closeEarly = () =>
    ask({
      intent: 'check',
      title: `Close ${loan.id} early?`,
      body: `Records ${inr(progress.left)} repaid outside payroll and closes the loan. Payroll stops recovering instalments from the next run.`,
      confirm: `Record ${inr(progress.left)} and close`,
      cancel: 'Keep it open',
      onConfirm: () => {
        const refused = recordRepayment(me, loan.id, progress.left)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Loan closed', rec: loan.id })
      },
    })
  const money = canAll && open ? (
    <>
      <Btn variant="outline" onClick={repay}>Record a repayment</Btn>
      <Btn variant="outline" onClick={closeEarly}>Close early</Btn>
    </>
  ) : null

  const deciding = canAll && loan.st === 'requested' && loan.who !== me.id
  const first = (person?.n ?? whoName(loan.who)).split(' ')[0] ?? ''
  const net = person ? monthlyNetOf(person) : 0
  const others = loans.filter((l) => l.who === loan.who && l.id !== loan.id)
  const policy = person ? policyCheck(loan.kind, loan.amt, structureOf(person).gross, net, others) : null
  const limit = loan.kind === 'advance' ? `${LOAN_POLICY.advancePctOfNet}% of monthly net` : `${LOAN_POLICY.loanMultipleOfGross}× monthly gross`
  const share = loan.kind === 'advance' && net ? Math.round((loan.amt / net) * 100) : null
  const decideCard = deciding ? (
    <Card padded top={14}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_18rem]">
          <h2 className="tf-heading">Against the policy</h2>
          <p className={`mt-1 text-sm ${policy && !policy.ok ? 'text-danger-text' : ''}`}>
            {share === null ? `The limit is ${limit}.` : `${inr(loan.amt)} is ${share}% of ${first}’s monthly net. The limit is ${limit}.`}{' '}
            {policy?.ok ? `Within the limit · no other ${loan.kind === 'loan' ? 'loan' : 'advance'} open.` : (policy?.reason ?? '')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={() => confirm('approve', loan)}>Approve</Btn>
          <Btn variant="outline" onClick={() => confirm('reject', loan)}>
            Decline
          </Btn>
        </div>
      </div>
    </Card>
  ) : null

  const actions =
    deciding ? undefined : canAll && loan.st === 'active' ? (
      <>
        {money}
        <Btn variant="outline" onClick={() => confirm('pause', loan)}>
          Pause
        </Btn>
      </>
    ) : canAll && loan.st === 'paused' ? (
      <>
        {money}
        <Btn onClick={() => confirm('resume', loan)}>Resume</Btn>
      </>
    ) : undefined

  return (
    <>
      <PageHead
        parent={loan.who === me.id ? { to: '/me/pay', label: 'My pay' } : { to: '/payroll', search: { part: 'loans' }, label: 'Loans' }}
        title={`${person?.n ?? whoName(loan.who)} · ${labelOf(LNKIND, loan.kind)[0]}`}
        sub={<Chip kind={labelOf(LNSTATUS, loan.st)[1]}>{labelOf(LNSTATUS, loan.st)[0]}</Chip>}
        actions={actions}
      />

      <Fault text={fault} />
      {decideCard}
      <Tabs
        tabs={[...TABS]}
        value={tab}
        onChange={(t) => {
          setTab(t)
          go({ to: '/me/pay/loans/$loanId', params: { loanId: loan.id }, search: { tab: t }, replace: true })
        }}
      >
        {tab === 'Overview' ? (
          <div className="mt-3.5 grid items-stretch gap-4 min-[1081px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {loan.takenOn ? (
            <Card padded className="min-[1081px]:col-span-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b className="text-base">{progress.pct}% repaid</b>
                <span className="tabular-nums text-sm">
                  {inr(loan.paid)} of {inr(loan.amt)} · {inr(progress.left)} left
                  {progress.instalments ? ` · ${progress.instalments} instalment${progress.instalments === 1 ? '' : 's'} to go` : ''}
                </span>
              </div>
              <div className="mt-2">
                <Meter value={loan.paid} max={loan.amt} tone={progress.left ? undefined : 'ok'} />
              </div>
            </Card>
          ) : null}
          <Card padded>
            <KeyValues
              rows={[
                [
                  'Person',
                  person ? (
                    <LinkButton label={`Open ${person.n}`} onClick={() => go({ to: '/people/$personId', params: { personId: person.id } })}>
                      {person.n}
                    </LinkButton>
                  ) : (
                    whoName(loan.who)
                  ),
                ],
                ['Department', person?.dep.map(stageName).join(', ') ?? '—'],
                ['Type', labelOf(LNKIND, loan.kind)[0]],
                ['Principal', inr(loan.amt)],
                [loan.kind === 'advance' ? `Taken back from ${loan.takenOn ? 'pay' : `${firstPayslip(now())} pay`}` : 'EMI', inr(loan.emi)],
                ['Purpose', loan.note],
              ]}
            />
          </Card>
          <Card padded>
            <KeyValues
              rows={[
                ['Requested', at(loan.reqAt)],
                ...(loan.decidedBy
                  ? ([['Decided by', <>{whoName(loan.decidedBy)} · {loan.decidedAt ? at(loan.decidedAt) : '—'}</>]] as [string, ReactNode][])
                  : []),
                ...(loan.takenOn ? ([['Disbursed', at(loan.takenOn)]] as [string, ReactNode][]) : []),
              ]}
            />
          </Card>
          </div>
        ) : null}

        {tab === 'Schedule' ? (
          <Card top={14}>
            <DataTable
              frame={false}
              noun="instalments"
              min={500}
              cols={[{ l: '#', w: 60, f: 0 }, { l: 'Due' }, { l: 'Amount', w: 140, f: 0, num: true }, { l: 'Status', w: 220, f: 0 }]}
              rows={schedule.map((r) => {
                const [label, chip] = instalmentStatus(r, runs)
                return {
                  id: String(r.seq),
                  c: [
                    { v: r.seq, mono: true },
                    { v: r.due, sort: r.seq },
                    { v: inr(r.amount), mono: true, sort: r.amount },
                    { v: label, chip, sort: r.seq },
                  ],
                }
              })}
              emptyText="No schedule until this request is approved. Once it is, each month’s instalment is listed here."
            />
          </Card>
        ) : null}

        {tab === 'Activity' ? (
          <Card padded top={14}>
            {timeline.length ? (
              <Timeline entries={timeline} />
            ) : (
              <Note margin={0}>
                Nothing recorded yet.
              </Note>
            )}
          </Card>
        ) : null}
      </Tabs>
    </>
  )
}

export default function LoanDetailRoute() {
  const book = useLoansBook()
  return <ServerScreen title="Loan" needs={['loans.request']} connected={book.server} server={<ServerLoanDetail />} seed={<LoanDetail />} />
}
