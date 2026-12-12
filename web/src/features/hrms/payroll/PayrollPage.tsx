import { Refusal } from '@/shared/lib/refusal'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Empty, Refusal as RefusalPanel } from '@/shared/ui/Banner'
import { Select } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useVariant } from '@/shared/lib/appearance'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import type { RowAction } from '@/shared/ui/RowActions'
import { PAYMONTHS } from '@/data/hrms'
import { payTotals } from '@/domain/payroll/payroll'
import { PAY_WORDS, payParts } from '@/domain/payroll/payWords'
import { inr } from '@/domain/company/money'
import { registerRows } from '@/domain/payroll/payrollCsv'
import { bankProblem } from '@/shared/lib/forms'
import { recoverForRun, useLoans } from '@/domain/loans/loanStore'
import { useClaims } from '@/domain/payroll/claims'
import { LATEST_PAY_MONTH, payCfgOf, runClosed, runIn, runStateOf, setRunState, useRuns } from '@/domain/payroll/payruns'
import { useStaff } from '@/domain/people/roster'
import type { RunState } from '@/data/types'
import { Leaver } from './Leaver'
import { CostTab, useSaveCsv } from '@/features/hrms/payroll/tabs/CostTab'
import { RegisterTab } from '@/features/hrms/payroll/tabs/RegisterTab'
import { RunTab } from '@/features/hrms/payroll/tabs/RunTab'
import { MAIN_TAB_NAME, PAYROLL_TABS, payrollSearch, payrollTab, type PayrollTab as Tab } from './payrollView'
import { CLOSED_TO_EDITS, nowStep, payDayLine, primaryLabel, seedChecks, stageOfSeed, type Check, type FixKind } from './runChecklist'
import { now } from '@/shared/lib/clock'
import { StepPrimary, type CheckRow } from './PayrollSteps'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayroll } from './server/ServerPayroll'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { focusField } from './fixField'

const FIELD: Partial<Record<FixKind, string>> = { bank: 'Bank account', doj: 'Date of joining', ctc: 'Cost to company' }

function Payroll() {
  const reference = useVariant() === 'reference'
  const go = useGo()
  const { me } = useSession()
  const { toast } = useUi()
  const ask = useConfirm()
  const runs = useRuns()
  const staff = useStaff()
  const { loans } = useLoans()
  const claims = useClaims()
  const { editStaff } = useStaffEditor()
  const search = useSearch({ from: '/payroll' })
  const [reviewedIn, setReviewedIn] = useState<string | null>(null)

  const month = search.m && PAYMONTHS.includes(search.m) ? search.m : LATEST_PAY_MONTH
  const tab = payrollTab(search.tab)
  const view = (next: Tab, m: string) => go({ to: '/payroll', search: payrollSearch(next, m === LATEST_PAY_MONTH ? undefined : m), replace: true })
  const setTab = (next: Tab) => view(next, month)

  const run = runIn(runs, month)
  const stage = stageOfSeed(run.state)
  const reviewed = reviewedIn === month
  const step = nowStep(stage, reviewed)
  const totals = payTotals(month)
  const cfg = payCfgOf(month)
  const noCtc = (run.kept?.staff ?? staff).filter((x) => x.active !== false && !x.ctc)
  const problems = totals.list.flatMap((x) => bankProblem(x.p.bank) ?? [])
  const noBank = problems.length
  const bankNote = noBank ? (new Set(problems).size === 1 ? `${noBank} · ${(problems[0] ?? '').toLowerCase()}` : `${noBank} left out of the bank file`) : null
  const leavers = totals.list.map((x) => x.p).filter((p) => p.leaving)
  const save = useSaveCsv(month)

  const openPayslip = (id: string) => go({ to: '/payslips/$personId', params: { personId: id }, search: { m: month } })
  const fixOf = (kind: FixKind, id?: string): (() => void) => {
    const field = FIELD[kind]
    if (field && id) return () => {
      editStaff(id)
      focusField(field)
    }
    if (kind === 'payslip' && id) return () => openPayslip(id)
    if (kind === 'leaving') return () => setTab('Leaving employees')
    if (kind === 'register') return () => setTab('Register')
    return () => go({ to: '/approvals', search: { kind: 'claim' } })
  }
  const rowOf = (c: Check): CheckRow => ({ key: c.key, title: c.title, detail: c.detail, bad: c.bad, fix: c.fix && { label: c.fix.label, onPress: fixOf(c.fix.kind, c.fix.id) }, list: c.list?.map(rowOf) })
  const checks = seedChecks({ month, list: totals.list, noCtc, loans, claims }).map(rowOf)

  const setState = (to: RunState, title: string, undo?: () => void) => {
    const refused = setRunState(me, month, to)
    if (refused) throw new Refusal(refused)
    toast({ title, rec: month, ...(undo ? { action: { label: 'Undo', on: undo, undo: true } } : {}) })
  }

  const parts = payParts(totals)
  const net: [string, string][] = [[PAY_WORDS.paid, inr(parts.paid)], ...(parts.claims ? [[PAY_WORDS.claims, inr(parts.claims)] as [string, string]] : [])]

  const lockRun = () =>
    ask({
      intent: 'check',
      title: `Lock attendance for ${month}?`,
      body: reference
        ? `Days present, paid leave and unpaid days for ${month} are frozen at today’s figures, so salaries are worked out on numbers that stop moving. Leave or attendance approved after this is not counted in ${month}.${noCtc.length ? ` ${noCtc.length} active ${noCtc.length === 1 ? 'person has' : 'people have'} no salary set and will not be paid this month.` : ''} The message that follows offers Undo.`
        : `Attendance is frozen at today’s figures, so the payroll is worked out on numbers that stop moving.${noCtc.length ? ` ${noCtc.length} active ${noCtc.length === 1 ? 'person has' : 'people have'} no salary set and will not be paid this month.` : ''}`,
      facts: [
        [reference ? 'Employees on payroll' : 'People', String(totals.list.length)],
        ['Unpaid days', String(totals.lop.reduce((a, x) => a + x.unpaid, 0))],
        [reference ? 'Gross earnings' : 'Gross', inr(totals.gross)],
        ...net,
      ],
      confirm: 'Lock attendance',
      cancel: 'Not yet',
      onConfirm: () =>
        setState('locked', 'Attendance locked', () => {
          setReviewedIn(null)
          setRunState(me, month, 'draft')
        }),
    })

  const finishReview = () => {
    setReviewedIn(month)
    toast({ title: 'Review finished', rec: month, text: 'Next: approve.', action: { label: 'Undo', on: () => setReviewedIn(null), undo: true } })
  }

  const approveRun = () =>
    ask({
      intent: 'check',
      title: `Approve ${month} payroll?`,
      body: `${inr(parts.paid)} to ${totals.list.length} people${parts.claims ? `, including ${inr(parts.claims)} in claims` : ''}. After this the month is closed to edits.`,
      facts: [
        ['People', String(totals.list.length)],
        ...net,
      ],
      confirm: `Approve ${month} payroll`,
      cancel: 'Not yet',
      typeToConfirm: me.n,
      onConfirm: () => {
        const refused = recoverForRun(me, month, totals.list.map((x) => x.p.id))
        if (refused) throw new Refusal(refused)
        setState('approved', 'Payroll approved')
      },
    })

  const publishRun = () =>
    ask({
      intent: 'check',
      title: `Publish ${totals.list.length} payslips?`,
      body: `Everyone on the run sees their ${month} payslip in My pay straight away. The bank file for ${cfg.bankName} is ready at the same time.`,
      facts: [
        ['Accounts', String(totals.list.length)],
        ...net,
      ],
      confirm: `Publish ${month} payslips`,
      cancel: 'Cancel',
      onConfirm: () => setState('paid', 'Payslips published'),
    })

  const startOver = () =>
    ask({
      intent: 'loss',
      title: `Start ${month} over?`,
      body: 'Attendance opens again and the figures follow leave and corrections until it is locked again.',
      confirm: 'Start over',
      cancel: 'Keep it',
      onConfirm: () => {
        setReviewedIn(null)
        setState('draft', `${month} is open again`)
      },
    })

  const press = () => (step === 'attendance' ? lockRun() : step === 'review' ? finishReview() : step === 'approve' ? approveRun() : step === 'publish' ? publishRun() : undefined)

  const more: RowAction[] = [
    { label: 'Export the register as CSV', onSelect: () => save('payroll-register', registerRows(totals.list), 'people') },
    { label: 'Pay settings', onSelect: () => go({ to: '/settings/$section', params: { section: 'pay' } }) },
    { label: 'Start over', danger: true, refused: runClosed(run.state) ? CLOSED_TO_EDITS : stage === 'open' ? `Attendance for ${month} is not locked yet, so there is nothing to start over.` : null, onSelect: startOver },
  ]

  const tabs = PAYROLL_TABS.map((t): [Tab, number | null, string?] => {
    const count = t === 'Leaving employees' ? leavers.length || null : null
    const shown = reference ? undefined : MAIN_TAB_NAME[t]
    return shown ? [t, count, shown] : [t, count]
  })

  return (
    <>
      <PageHead
        band
        title="Payroll"
        sub={`${month} · ${runStateOf(run.state)[0]} · ${totals.list.length} people`}
        actions={<Select label="Payroll month" className="w-44" value={month} onChange={(m) => view(tab, m)} options={PAYMONTHS.map((m) => [m, m] as const)} />}
        more={more}
        tabs={<Tabs id="payroll" tabs={tabs} value={tab} onChange={setTab} />}
      />

      <TabPanel id="payroll" index={PAYROLL_TABS.indexOf(tab)}>
        {tab === 'This month' ? (
          <RunTab
            facts={{ month, people: totals.list.length, server: false, unpaid: totals.lop.reduce((a, x) => a + x.unpaid, 0), by: run.by, bank: cfg.bankName }}
            stage={stage}
            reviewed={reviewed}
            totals={totals}
            checks={checks}
            noBank={noBank}
            bankNote={bankNote}
            register={() => setTab('Register')}
            line={step ? payDayLine(month, cfg.payDay, now()) : null}
            action={<StepPrimary step={step} label={primaryLabel(step, false)} onPress={press} />}
          />
        ) : null}
        {tab === 'Register' ? <RegisterTab month={month} totals={totals} openPayslip={openPayslip} /> : null}
        {tab === 'Payroll costs and filings' ? <CostTab month={month} totals={totals} /> : null}
        {tab === 'Leaving employees'
          ? leavers.length
            ? leavers.map((p) => <Leaver key={p.id} p={p} onOpen={() => go({ to: '/people/$personId', params: { personId: p.id } })} />)
            : <Empty good title="Nobody is leaving">When someone’s leaving is recorded on their page, their final settlement shows here until it is paid.</Empty>
          : null}
      </TabPanel>
    </>
  )
}

function NotPayroll() {
  const go = useGo()
  return (
    <>
      <PageHead title="Payroll" />
      <RefusalPanel
        cap="pricing"
        words="see pay and payroll"
        what="open this screen"
        who="Your own payslips, claims and advances are in My pay."
        back={
          <Btn size="sm" variant="outline" onClick={() => go({ to: '/me/pay' })}>
            Open My pay
          </Btn>
        }
      />
    </>
  )
}

function SeedPayroll() {
  const { can } = useSession()
  return can('pricing') ? <Payroll /> : <NotPayroll />
}

export default function PayrollRoute() {
  const book = usePayrollBook()
  return <ServerScreen title="Payroll" needs={['payroll.view']} connected={book.server} server={<ServerPayroll />} seed={<SeedPayroll />} />
}
