import { useStageName } from '@/domain/company/naming'
import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn } from '@/shared/ui/Button'
import { QuickViews } from '@/shared/ui/QuickViews'
import { Card, Label } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { PageHead } from '@/shared/ui/PageHead'
import { ErrorBoundary } from '@/shared/ui/ErrorBoundary'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { LNKIND, LNSTATUS } from '@/data/loans'
import { PAYMONTHS } from '@/data/hrms'
import { whoName, useStaff } from '@/domain/people/roster'
import { inr } from '@/domain/company/money'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { useGo } from '@/shared/hooks/useGo'
import { LOAN_POLICY, loanDeductionsFor, nextPayrollMonth, outstanding, recoveredInMonth } from '@/domain/loans/loans'
import { useLoanConfirm } from './useLoanConfirm'
import { runClosed, useRuns } from '@/domain/payroll/payruns'
import { useLoans } from '@/domain/loans/loanStore'
import type { LoanStatus } from '@/data/types'
import { fmtDate, labelOf } from '@/shared/lib/format'
import { DataTable } from '@/shared/ui/DataTable'
import { loanRows } from './loans'
import { Inline, Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { useLoansBook } from '@/domain/loans/loansBook'
import { ServerLoans } from './server/ServerLoans'
import { FilterBar } from '@/shared/ui/FilterBar'
import { Banner } from '@/shared/ui/Banner'


const TABS: [LoanStatus | 'all', string][] = [
  ['all', 'All'],
  ['requested', 'Requested'],
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['closed', 'Closed'],
  ['rejected', 'Rejected'],
]

function Loans() {
  const staff = useStaff()
  const stageName = useStageName()
  const go = useGo()
  const { me, can } = useSession()
  const { toast } = useUi()
  const { loans, payments } = useLoans()

  const { pill } = useSearch({ from: '/loans' })
  const tab: LoanStatus | 'all' = TABS.find(([key]) => key === pill)?.[0] ?? 'all'
  const setTab = (key: LoanStatus | 'all') => go({ to: '/loans', search: key === 'all' ? {} : { pill: key }, replace: true })
  const [q, setQ] = useState('')

  const canAll = can('pricing')
  const scope = useMemo(
    () => (canAll ? loans : loans.filter((l) => l.who === me.id)),
    [canAll, loans, me.id],
  )

  const query = q.trim().toLowerCase()
  const filtered = useMemo(() => {
    const byTab = tab === 'all' ? scope : scope.filter((l) => l.st === tab)
    return query ? byTab.filter((l) => whoName(l.who).toLowerCase().includes(query)) : byTab
  }, [scope, tab, query])

  const sorted = useMemo(() => [...filtered].sort((a, b) => b.reqAt.getTime() - a.reqAt.getTime()), [filtered])

  const scopeIds = useMemo(() => new Set(scope.map((l) => l.id)), [scope])
  const scopedPayments = useMemo(() => payments.filter((p) => scopeIds.has(p.loanId)), [payments, scopeIds])
  const recoveredMonth = [...PAYMONTHS].reverse().find((m) => scopedPayments.some((p) => p.mn === m)) ?? null
  const recoveredAmt = recoveredMonth ? recoveredInMonth(scopedPayments, recoveredMonth) : 0

  const openCount = scope.filter((l) => l.st === 'active' || l.st === 'paused').length
  const outstandingTotal = scope
    .filter((l) => l.st === 'active' || l.st === 'paused')
    .reduce((a, l) => a + outstanding(l), 0)
  const activeCount = scope.filter((l) => l.st === 'active').length
  const requestedCount = scope.filter((l) => l.st === 'requested').length

  const runs = useRuns()
  const previewMonth = nextPayrollMonth((mn) => runClosed(runs[mn]?.state))
  const activeOwners = useMemo(
    () => [...new Set(loans.filter((l) => l.st === 'active').map((l) => l.who))],
    [loans],
  )
  const previewRows = useMemo(
    () => activeOwners.flatMap((pid) => loanDeductionsFor(pid, previewMonth, loans, payments)),
    [activeOwners, previewMonth, loans, payments],
  )

  const exportLoans = () => {
    const out = downloadCSV(csvName('loans-advances'), [
      ['Person', 'Type', 'Principal', 'EMI', 'Balance', 'Status', 'Requested'],
      ...sorted.map((l) => [
        whoName(l.who),
        labelOf(LNKIND, l.kind)[0],
        l.amt,
        l.emi,
        outstanding(l),
        labelOf(LNSTATUS, l.st)[0],
        fmtDate(l.reqAt),
      ]),
    ])
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} rows` })
  }

  const [confirm, fault, approveAll] = useLoanConfirm()
  const waiting = canAll ? scope.filter((l) => l.st === 'requested' && l.who !== me.id) : []

  return (
    <>
      <PageHead
        title="Loans & advances"
        sub={`${canAll ? `${waiting.length} waiting on you · ` : ''}${inr(outstandingTotal)} outstanding`}
        actions={
          <>
            {canAll ? (
              <Btn variant="outline" onClick={exportLoans}>
                ↓ Export CSV
              </Btn>
            ) : null}
            <Btn onClick={() => go({ to: '/loans/new' })}>+ New request</Btn>
          </>
        }
      />

      {waiting.length ? (
        <Card padded bottom={16}>
          <Inline justify="space-between" wrap>
            <Label>Waiting on you — {waiting.length}</Label>
            {waiting.length > 1 ? (
              <Btn variant="outline" size="sm" onClick={() => approveAll(waiting)}>
                Approve all {waiting.length}
              </Btn>
            ) : null}
          </Inline>
          <div className="grid gap-2 mt-2">
            {waiting.map((l) => (
              <Inline key={l.id} justify="space-between" wrap gap={8}>
                <span className="text-13">
                  <b>{whoName(l.who)}</b> · {labelOf(LNKIND, l.kind)[0]} of <span className="font-mono tabular-nums">{inr(l.amt)}</span> at{' '}
                  <span className="font-mono tabular-nums">{inr(l.emi)}</span> a month · {l.note}
                </span>
                <span className="flex gap-1.5">
                  <Btn variant="outline" size="sm" onClick={() => confirm('reject', l)}>
                    Reject
                  </Btn>
                  <Btn size="sm" onClick={() => confirm('approve', l)}>
                    Approve
                  </Btn>
                </span>
              </Inline>
            ))}
          </div>
        </Card>
      ) : null}

      <Kpis>
        <Kpi title="Outstanding" value={inr(outstandingTotal)} valueSize={23} detail={`${openCount} open`} />
        <Kpi title="Active" value={activeCount} />
        <Kpi title="Requested" value={requestedCount} tone={requestedCount ? 'warn' : undefined} />
        <Kpi
          title={recoveredMonth ? `Recovered · ${recoveredMonth.split(' ')[0]}` : 'Recovered'}
          value={inr(recoveredAmt)}
          valueSize={23}
          valueTone="ok"
        />
      </Kpis>

      <div className="mt-4">
        <Fault text={fault} />
          <FilterBar search={{ label: 'Search by person', value: q, onChange: setQ }} facets={
            <QuickViews
              views={TABS.map(([key, label]) => ({ key, label, count: key === 'all' ? scope.length : scope.filter((l) => l.st === key).length }))}
              active={tab}
              onPick={(k) => setTab(k as typeof tab)}
            />
          } />

          <Card top={12}>
            <DataTable
              fill={!canAll}
              frame={false}
              noun="loans"
              min={990}
              cols={[
                { l: 'Person', w: 180, f: 1.6 },
                { l: 'Type', w: 130, f: 0 },
                { l: 'Principal', w: 100, f: 0, num: true },
                { l: 'EMI', w: 90, f: 0, num: true },
                { l: 'Balance', w: 100, f: 0, num: true },
                { l: 'Next', w: 90, f: 0 },
                { l: 'Status', w: 110, f: 0 },
                { l: '', w: 190, f: 0, sort: false },
              ]}
              rows={loanRows(sorted, staff, payments).map(({ l, person, balance, next, month }) => ({
                id: l.id,
                onClick: () => go({ to: '/loans/$loanId', params: { loanId: l.id } }),
                label: `Open ${person?.n ?? whoName(l.who)}’s ${labelOf(LNKIND, l.kind)[0].toLowerCase()}`,
                c: [
                  {
                    raw: (
                      <Inline gap={8}>
                        <Avatar name={person?.n ?? whoName(l.who)} />
                        <div>
                          <b>{person?.n ?? whoName(l.who)}</b>
                          {person?.dep.length ? <div className="tf-cell-sub">{stageName(person.dep[0] ?? '')}</div> : null}
                        </div>
                      </Inline>
                    ),
                    sort: person?.n ?? whoName(l.who),
                  },
                  { v: labelOf(LNKIND, l.kind)[0], small: true },
                  { v: inr(l.amt), mono: true, sort: l.amt },
                  { v: inr(l.emi), mono: true, sort: l.emi },
                  { v: l.st === 'rejected' ? '—' : inr(balance), mono: true, sort: l.st === 'rejected' ? 0 : balance },
                  { v: l.st === 'paused' ? 'Paused' : l.st === 'active' ? (next ?? '—') : '—', small: true, sort: month },
                  { v: labelOf(LNSTATUS, l.st)[0], chip: labelOf(LNSTATUS, l.st)[1] },
                  {
                    raw:
                      canAll && l.st === 'requested' && l.who !== me.id ? (
                        <span className="flex gap-1.5">
                          <Btn variant="outline" size="sm" onClick={() => confirm('reject', l)}>
                            Reject
                          </Btn>
                          <Btn size="sm" onClick={() => confirm('approve', l)}>
                            Approve
                          </Btn>
                        </span>
                      ) : canAll && l.st === 'active' ? (
                        <Btn variant="outline" size="sm" onClick={() => confirm('pause', l)}>
                          Pause
                        </Btn>
                      ) : canAll && l.st === 'paused' ? (
                        <Btn variant="outline" size="sm" onClick={() => confirm('resume', l)}>
                          Resume
                        </Btn>
                      ) : null,
                  },
                ],
              }))}
              emptyText={
                q || tab !== 'all'
                  ? 'No loan or advance matches this filter. Choose All or clear the search.'
                  : 'No loans or advances yet. A request made with + New request appears here for an admin who can see pay to decide.'
              }
              emptyAction={
                <Btn size="sm" onClick={() => go({ to: '/loans/new' })}>
                  + New request
                </Btn>
              }
            />
          </Card>
      </div>

      {canAll ? (
        <Inline className="mt-4" align="start" wrap gap={16}>
          <Card padded className="flex-[1_1_280px]">
            <Label>Payroll — {previewMonth} preview</Label>
            {previewRows.length ? (
              <div className="grid gap-2 mt-3">
                {previewRows.map((d) => (
                  <Inline key={d.loan.id} align={false} justify="space-between" className="text-13">
                    <span>
                      {whoName(d.loan.who)} · {d.loan.kind === 'loan' ? 'EMI' : 'advance recovery'}
                    </span>
                    <span className="font-mono tabular-nums">{inr(d.amount)}</span>
                  </Inline>
                ))}
              </div>
            ) : (
              <Note top={10}>
                Nothing due next run.
              </Note>
            )}
            <Banner tone="success" className="text-13 mt-3">Injected automatically when the run advances.</Banner>
          </Card>

          <Card padded className="flex-[1_1_280px]">
            <Label>Policy limits</Label>
            <div className="grid gap-2 mt-2.5 text-13">
              <Inline align={false} justify="space-between">
                <span>Advance</span>
                <b>≤ {LOAN_POLICY.advancePctOfNet}% of monthly net</b>
              </Inline>
              <Inline align={false} justify="space-between">
                <span>Loan</span>
                <b>≤ {LOAN_POLICY.loanMultipleOfGross}× monthly gross</b>
              </Inline>
              <Inline align={false} justify="space-between">
                <span>Concurrent</span>
                <b>1 loan + 1 advance</b>
              </Inline>
            </div>
            <Banner tone="warning" className="mt-3"><div className="text-13">
                A request is decided by an admin who can see pay — never the person who asked for it.
              </div></Banner>
          </Card>
        </Inline>
      ) : null}
    </>
  )
}

export default function LoansRoute() {
  const book = useLoansBook()
  return (
    <ErrorBoundary what="Loans & advances">
      <ServerScreen title="Loans & advances" needs={['loans.request']} connected={book.server} server={<ServerLoans />} seed={<Loans />} />
    </ErrorBoundary>
  )
}
