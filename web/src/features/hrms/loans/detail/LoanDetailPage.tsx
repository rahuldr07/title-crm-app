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
import { fmtDate, fmtDT, labelOf } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { Fault } from '@/shared/ui/Fault'
import { eventLabel } from '@/domain/loans/loans.map'

const at = (d: Date) =>
  d.getHours() === 0 && d.getMinutes() === 0 ? (
    fmtDate(d)
  ) : (
    <>
      {fmtDT(d)} <Zone z="IST" />
    </>
  )
import { useGo } from '@/shared/hooks/useGo'
import { activityFor, outstanding, scheduleFor } from '@/domain/loans/loans'
import { useLoanConfirm } from '@/features/hrms/loans/useLoanConfirm'
import { useLoans } from '@/domain/loans/loanStore'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

const TABS = ['Overview', 'Schedule', 'Activity'] as const
type Tab = (typeof TABS)[number]

const isTab = (v: unknown): v is Tab => TABS.includes(v as Tab)

function LoanDetail() {
  const { loanId } = useParams({ from: '/loans/$loanId' })
  const { tab: tabParam } = useSearch({ from: '/loans/$loanId' })
  const go = useGo()
  const stageName = useStageName()
  const { me, can } = useSession()
  const { loans, payments, events } = useLoans()
  const everyone = useStaff()
  const [confirm, fault] = useLoanConfirm()

  const [tab, setTab] = useState<Tab>(isTab(tabParam) ? tabParam : 'Overview')

  const loan = loans.find((l) => l.id === loanId)
  const canAll = can('pricing')
  const visible = loan && (loan.who === me.id || canAll)

  if (!loan || !visible) {
    return <NotFoundRecord what="loan or advance" backTo="/loans" backLabel="Loans & advances" />
  }

  const person = findPerson(everyone, loan.who)
  const schedule = scheduleFor(loan, payments)
  const activity = activityFor(loan.id, events, payments)

  const timeline: TimelineEntry[] = activity.map((a, i) => ({
    id: `${a.kind}-${i}`,
    when: at(a.at),
    who: a.kind === 'event' ? whoName(a.event!.by) : `Payroll — ${a.payment!.mn}`,
    what:
      a.kind === 'event'
        ? `${eventLabel(a.event!.action)}${a.event!.note ? ` — ${a.event!.note}` : ''}`
        : `${inr(a.payment!.amt)} recovered`,
  }))

  const actions =
    canAll && loan.st === 'requested' && loan.who !== me.id ? (
      <>
        <Btn variant="outline" onClick={() => confirm('reject', loan)}>
          Reject
        </Btn>
        <Btn onClick={() => confirm('approve', loan)}>Approve</Btn>
      </>
    ) : canAll && loan.st === 'active' ? (
      <Btn variant="outline" onClick={() => confirm('pause', loan)}>
        Pause
      </Btn>
    ) : canAll && loan.st === 'paused' ? (
      <Btn onClick={() => confirm('resume', loan)}>Resume</Btn>
    ) : undefined

  return (
    <>
      <PageHead
        parent={{ to: '/loans', label: 'Loans & advances' }}
        title={`${person?.n ?? whoName(loan.who)} — ${labelOf(LNKIND, loan.kind)[0]}`}
        sub={<Chip kind={labelOf(LNSTATUS, loan.st)[1]}>{labelOf(LNSTATUS, loan.st)[0]}</Chip>}
        actions={actions}
      />

      <Fault text={fault} />
      <Tabs
        tabs={[...TABS]}
        value={tab}
        onChange={(t) => {
          setTab(t)
          go({ to: '/loans/$loanId', params: { loanId: loan.id }, search: { tab: t }, replace: true })
        }}
      >
        {tab === 'Overview' ? (
          <Card padded className="max-w-160" top={14}>
            <KeyValues
              rows={[
                [
                  'Person',
                  person ? (
                    <LinkButton label={`Open ${person.n}`} onClick={() => go({ to: '/staff/$personId', params: { personId: person.id } })}>
                      {person.n}
                    </LinkButton>
                  ) : (
                    whoName(loan.who)
                  ),
                ],
                ['Department', person?.dep.map(stageName).join(', ') ?? '—'],
                ['Type', labelOf(LNKIND, loan.kind)[0]],
                ['Principal', inr(loan.amt)],
                ['EMI', inr(loan.emi)],
                ['Paid so far', `${inr(loan.paid)} · ${loan.amt ? Math.round((loan.paid / loan.amt) * 100) : 0}% repaid`],
                ['Balance', inr(outstanding(loan))],
                ['Requested', at(loan.reqAt)],
                ...(loan.decidedBy
                  ? ([['Decided by', <>{whoName(loan.decidedBy)} · {loan.decidedAt ? at(loan.decidedAt) : '—'}</>]] as [string, ReactNode][])
                  : []),
                ...(loan.takenOn ? ([['Disbursed', at(loan.takenOn)]] as [string, ReactNode][]) : []),
                ['Purpose', loan.note],
              ]}
            />
          </Card>
        ) : null}

        {tab === 'Schedule' ? (
          <Card top={14}>
            <DataTable
              frame={false}
              noun="instalments"
              min={500}
              cols={[{ l: '#', w: 60, f: 0 }, { l: 'Due' }, { l: 'Amount', w: 140, f: 0, num: true }, { l: 'Status', w: 120, f: 0 }]}
              rows={schedule.map((r) => ({
                id: String(r.seq),
                c: [
                  { v: r.seq, mono: true },
                  { v: r.due, sort: r.seq },
                  { v: inr(r.amount), mono: true, sort: r.amount },
                  {
                    v: r.status === 'paid' ? 'Paid' : r.status === 'due' ? 'Due next' : 'Upcoming',
                    chip: r.status === 'paid' ? 'v' : r.status === 'due' ? 'r' : 'n',
                    sort: r.seq,
                  },
                ],
              }))}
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
