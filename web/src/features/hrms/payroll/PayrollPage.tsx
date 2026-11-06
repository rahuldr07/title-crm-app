import { Fault } from '@/shared/ui/Fault'
import { Refusal } from '@/shared/lib/refusal'
import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Btn, Pill } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { RequireCap } from '@/shared/ui/RequireCap'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { PAYMONTHS } from '@/data/hrms'
import { nextRunAction, paidStaff, payTotals, stepIndex } from '@/domain/payroll/payroll'
import { inr } from '@/domain/company/money'
import { csvName, downloadCSV, type CsvRow } from '@/shared/lib/csv'
import { registerRows } from '@/domain/payroll/payrollCsv'
import { bankProblem } from '@/shared/lib/forms'
import { recoverForRun } from '@/domain/loans/loanStore'
import { LATEST_PAY_MONTH, payCfgOf, runIn, runStateOf, setRunState, useRuns } from '@/domain/payroll/payruns'
import { useStaff } from '@/domain/people/roster'
import type { RunState } from '@/data/types'
import { Leaver } from './Leaver'
import { CostTab } from '@/features/hrms/payroll/tabs/CostTab'
import { RegisterTab } from '@/features/hrms/payroll/tabs/RegisterTab'
import { RunTab } from '@/features/hrms/payroll/tabs/RunTab'
import { PAYROLL_TABS, payrollSearch, payrollTab, type PayrollTab as Tab } from './payrollView'
import { bankFile } from './payrollFiles'
import { Note } from '@/shared/ui/Layout'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { usePayrollBook } from '@/domain/payroll/payrollBook'
import { ServerPayroll } from './server/ServerPayroll'
import { FilterBar } from '@/shared/ui/FilterBar'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { focusField } from './fixField'
import { useSelectedInView } from '@/shared/hooks/useSelectedInView'

function Payroll() {
  const navigate = useGo()
  const { me } = useSession()
  const { toast } = useUi()
  const ask = useConfirm()

  const runs = useRuns()
  const staff = useStaff()
  const search = useSearch({ from: '/payroll' })
  const month = search.m && PAYMONTHS.includes(search.m) ? search.m : LATEST_PAY_MONTH
  const tab = payrollTab(search.tab)
  const view = (next: Tab, m: string) =>
    navigate({ to: '/payroll', search: payrollSearch(next, m === LATEST_PAY_MONTH ? undefined : m), replace: true })
  const setTab = (next: Tab) => view(next, month)
  const setMonth = (m: string) => view(tab, m)

  const run = runIn(runs, month)
  const strip = useSelectedInView<HTMLDivElement>(month)
  const [stateLabel, , stateNote] = runStateOf(run.state)
  const totals = payTotals(month)

  const onPayroll = paidStaff(month)
  const noCtc = (run.kept?.staff ?? staff).filter((x) => x.active !== false && !x.ctc)
  const noBank = onPayroll.filter((x) => bankProblem(x.bank) !== null)
  const noDoj = onPayroll.filter((x) => !x.doj)
  const leavers = onPayroll.filter((p) => p.leaving)

  const checks = noCtc.length + noBank.length + noDoj.length + totals.lop.length
  const blockers = noCtc.length + noBank.length
  const step = stepIndex(run.state)
  const action = nextRunAction(run.state)

  const TABS = PAYROLL_TABS.map((t): [Tab, number | null] => [t, t === 'The run' ? checks || null : t === 'Leavers' ? leavers.length || null : null])

  const sub =
    tab === 'The run'
      ? `${month} · ${stateLabel} · ${onPayroll.length} people on the payroll`
      : tab === 'Register'
        ? `${month} · every figure built from CTC and this month's attendance`
        : tab === 'Cost and statutory'
          ? `${month} · what the month costs, and what has to be remitted`
          : `Full and final settlement for anyone whose last day falls in ${month}`

  const openPerson = (id: string) => navigate({ to: '/staff/$personId', params: { personId: id } })
  const { editStaff } = useStaffEditor()
  const fix = (id: string, field: string) => {
    editStaff(id)
    focusField(field)
  }

  const openPayslip = (id: string) =>
    navigate({ to: '/payslips/$personId', params: { personId: id }, search: { m: month } })

  const setState = (to: RunState) => {
    const refused = setRunState(me, month, to)
    if (refused) throw new Refusal(refused)
    toast({ title: `Payroll ${runStateOf(to)[0].toLowerCase()}`, rec: month })
  }

  const lockRun = () =>
    ask({
      intent: 'check',
      title: `Lock attendance for ${month}?`,
      body: `Attendance is frozen at today’s figures. Payroll is then computed against a fixed set of numbers rather than a moving one.${
        noCtc.length
          ? ` ${noCtc.length} active ${noCtc.length === 1 ? 'person has' : 'people have'} no salary set and will not be paid at all this month. Locking does not stop you fixing that, but it is easier to fix now.`
          : ''
      }`,
      facts: [
        ['People', String(totals.list.length)],
        ['Gross', inr(totals.gross)],
        ['Net', inr(totals.net)],
      ],
      confirm: 'Lock attendance',
      cancel: 'Not yet',
      onConfirm: () => setState('locked'),
    })

  const approveRun = () =>
    ask({
      intent: 'check',
      title: `Approve ${month} payroll?`,
      body: `After this the month is closed to edits. Reopening an approved month should need a reason and leave a trace.${
        totals.lop.length ? ` ${totals.lop.length} ${totals.lop.length === 1 ? 'person has' : 'people have'} unpaid days: confirm those are right, this is the last easy moment.` : ''
      }`,
      facts: [
        ['People', String(totals.list.length)],
        ['Net', inr(totals.net)],
      ],
      confirm: `Approve ${month} payroll`,
      cancel: 'Not yet',
      typeToConfirm: me.n,
      onConfirm: () => {
        const refused = recoverForRun(
          me,
          month,
          totals.list.map((x) => x.p.id),
        )
        if (refused) throw new Refusal(refused)
        setState('approved')
      },
    })

  const publishRun = () =>
    ask({
      intent: 'check',
      title: `Publish ${totals.list.length} payslips?`,
      body: `Every person on the run can see their ${month} payslip from their own account, immediately. The bank file becomes available at the same time, drawn on ${payCfgOf(month).bankName}.`,
      facts: [
        ['Accounts', String(totals.list.length)],
        ['Net', inr(totals.net)],
      ],
      confirm: `Publish ${month} payslips`,
      cancel: 'Cancel',
      onConfirm: () => setState('paid'),
    })

  const advance = () => {
    if (run.state === 'draft') return lockRun()
    if (run.state === 'locked') return approveRun()
    if (run.state === 'approved') return publishRun()
  }

  const exportCsv = (name: string, rows: CsvRow[], noun: string) => {
    const out = downloadCSV(csvName(`${name}-${month.replace(' ', '-')}`), rows)
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} ${noun}` })
  }

  const exportRegister = () => exportCsv('payroll-register', registerRows(totals.list), 'people')

  const [fault, setFault] = useState<string | null>(null)

  const exportBankFile = () => {
    const file = bankFile(me, totals.list, month)
    if (!file.rows) return setFault(file.refused)
    setFault(null)
    const out = downloadCSV(csvName(`bank-file-${month.replace(' ', '-')}`), file.rows)
    toast({
      title: 'Bank file saved',
      rec: out.name,
      text: `${file.payable} credit${file.payable === 1 ? '' : 's'}${file.left ? `; ${file.left} left out for bank details that would bounce` : ''}`,
    })
  }

  return (
    <>
      <PageHead
        title="Payroll"
        sub={sub}
        actions={
          <>
            <Btn variant="outline" onClick={() => navigate({ to: '/company', search: { tab: 'Payroll' } })}>
              Settings
            </Btn>
            {tab === 'Register' ? (
              <Btn variant="outline" onClick={exportRegister}>
                Export register
              </Btn>
            ) : null}
            {tab === 'The run' && run.state === 'paid' ? (
              <Btn onClick={exportBankFile}>Bank file</Btn>
            ) : null}
          </>
        }
      />

      <div ref={strip}>
        <FilterBar label="Payroll month" compact views={<>
          {PAYMONTHS.map((m) => {
            const [label] = runStateOf(runIn(runs, m).state)
            return (
              <Pill key={m} on={month === m} onClick={() => setMonth(m)}>
                {m} <span className="font-normal">· {label}</span>
              </Pill>
            )
          })}
        </>} />
      </div>

      <Fault text={fault} />
      <Tabs tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'The run' ? (
          <RunTab
            month={month}
            run={run}
            stateLabel={stateLabel}
            stateNote={stateNote}
            action={action}
            advance={advance}
            step={step}
            totals={totals}
            blockers={blockers}
            checks={checks}
            noBank={noBank}
            noDoj={noDoj}
            noCtc={noCtc}
            setTab={setTab}
            fix={fix}
            openPayslip={openPayslip}
          />
        ) : null}

        {tab === 'Register' ? <RegisterTab totals={totals} openPayslip={openPayslip} /> : null}

        {tab === 'Cost and statutory' ? <CostTab month={month} totals={totals} exportCsv={exportCsv} /> : null}

        {tab === 'Leavers' ? (
          leavers.length ? (
            leavers.map((p) => <Leaver key={p.id} p={p} onOpen={() => openPerson(p.id)} />)
          ) : (
            <Card padded>
              <Note size="body" margin={0}>
                Nobody is leaving this month.
              </Note>
            </Card>
          )
        ) : null}
      </Tabs>
    </>
  )
}

export default function PayrollRoute() {
  const book = usePayrollBook()
  return (
    <ServerScreen
      title="Payroll"
      needs={['payroll.view']}
      connected={book.server}
      server={<ServerPayroll />}
      seed={
        <RequireCap cap="pricing" words="see pay and payroll">
          <Payroll />
        </RequireCap>
      }
    />
  )
}
