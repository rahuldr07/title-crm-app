import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useMemo, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Pill } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { PageHead } from '@/shared/ui/PageHead'
import { Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { downloadText } from '@/shared/lib/csv'
import { wallNow } from '@/shared/lib/clock'
import { istDay } from '@/shared/lib/ist'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, monthKeyOf, monthsBack, newestFirst, runFor, runStatus } from '@/domain/payroll/payroll.map'
import { usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import { CostPanel } from './CostPanel'
import { LeaversPanel } from './LeaversPanel'
import { RegisterPanel } from './RegisterPanel'
import { RunPanel } from './RunPanel'
import { FilterBar } from '@/shared/ui/FilterBar'

type Tab = 'The run' | 'Register' | 'Cost and statutory' | 'Leavers'

const TABS: Tab[] = ['The run', 'Register', 'Cost and statutory', 'Leavers']

export function ServerPayroll() {
  const go = useGo()
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { toast } = useUi()
  const today = istDay(wallNow())
  const known = newestFirst(book.runs)
  const months = useMemo(() => {
    const recent = monthsBack(monthKeyOf(today), 6)
    const all = new Set([...recent, ...known.map((r) => r.month)])
    return [...all].sort((a, b) => b.localeCompare(a))
  }, [today, known])
  const [picked, setPicked] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('The run')
  const [fault, refuse] = useRefusal()
  const month = picked ?? known[0]?.month ?? monthKeyOf(today)
  const run = runFor(book.runs, month)

  const start = async () => {
    if (!refuse(payrollRefusal(book, 'Starting a pay run', 'manage'))) return
    const out = await writes.createRun(month)
    toast(out.error ?? `${monthName(month)} run started`)
  }

  const exportRegister = async () => {
    if (!run) return
    const out = await writes.registerCsv(run.id)
    if (out.error || out.value === undefined) return toast(out.error ?? 'The export could not be read.')
    const name = `payroll-register-${month}.csv`
    downloadText(name, out.value)
    toast(`${name} — ${Math.max(0, out.value.trim().split('\n').length - 1)} people`)
  }

  const [label] = run ? runStatus(run.status) : ['Not started', 'n' as const, '']
  const sub =
    tab === 'The run'
      ? `${monthName(month)} · ${label}${run ? ` · ${run.payslip_count || 'live'} ${run.payslip_count ? 'payslips' : 'figures'}` : ''}`
      : tab === 'Register'
        ? `${monthName(month)} · every figure worked out by the server`
        : tab === 'Cost and statutory'
          ? `${monthName(month)} · what the month costs, and what has to be remitted`
          : 'Full and final settlement for anyone who is on notice or has left'

  return (
    <>
      <PageHead
        title="Payroll"
        sub={sub}
        actions={
          <>
            <Btn variant="outline" onClick={() => go({ to: '/company' })}>
              Settings
            </Btn>
            {tab === 'Register' && run ? (
              <Btn variant="outline" busy={busy} onClick={() => void exportRegister()}>
                Export register
              </Btn>
            ) : null}
          </>
        }
      />

      {book.unread.includes('runs') ? (
        <Banner tone="danger" title="Pay runs could not be read from the server">
          Reload to try again. Changes to payroll are off until they load.
        </Banner>
      ) : null}

      <FilterBar label="Payroll month" facets={<>
        {months.map((m) => {
          const r = runFor(book.runs, m)
          const [l, kind] = r ? runStatus(r.status) : ['Not started', 'n' as const, '']
          return (
            <Pill key={m} on={month === m} onClick={() => setPicked(m)}>
              {monthName(m)} <Chip kind={kind}>{l}</Chip>
            </Pill>
          )
        })}
      </>} />

      <Fault text={fault} />
      <Tabs tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'Leavers' ? (
          <LeaversPanel />
        ) : !run ? (
          <Banner tone="warning" title={`${monthName(month)} has no pay run yet`} action={<Btn busy={busy} onClick={() => void start()}>Start the run</Btn>}>
            Starting a run shows live figures for the month from salaries, attendance and leave. Nothing is committed until it is approved.
          </Banner>
        ) : tab === 'The run' ? (
          <RunPanel month={month} run={run} setTab={setTab} />
        ) : tab === 'Register' ? (
          <RegisterPanel run={run} />
        ) : (
          <CostPanel run={run} />
        )}
      </Tabs>
    </>
  )
}
