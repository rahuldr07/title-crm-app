import { PAY_WORDS } from '@/domain/payroll/payWords'
import type { ToastInput } from '@/shared/ui/toasts'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useMemo, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Select } from '@/shared/ui/Controls'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import type { RowAction } from '@/shared/ui/RowActions'
import { downloadText } from '@/shared/lib/csv'
import { wallNow } from '@/shared/lib/clock'
import { istDay } from '@/shared/lib/ist'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, monthKeyOf, monthsBack, newestFirst, rupees, runFor, runStatus } from '@/domain/payroll/payroll.map'
import { usePayrollRun, usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import { AdjustForm } from './AdjustForm'
import { CostPanel } from './CostPanel'
import { LeaversPanel } from './LeaversPanel'
import { RegisterPanel } from './RegisterPanel'
import { RunPanel } from './RunPanel'
import { MAIN_TAB_NAME, PAYROLL_TABS, payrollSearch, payrollTab, type PayrollTab as Tab } from '@/features/hrms/payroll/payrollView'
import { useVariant } from '@/shared/lib/appearance'
import { CLOSED_TO_EDITS, nowStep, primaryLabel, stageOfServer } from '@/features/hrms/payroll/runChecklist'
import { StepPrimary } from '@/features/hrms/payroll/PayrollSteps'

export function ServerPayroll() {
  const reference = useVariant() === 'reference'
  const go = useGo()
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const today = istDay(wallNow())
  const known = newestFirst(book.runs)
  const months = useMemo(() => {
    const recent = monthsBack(monthKeyOf(today), 6)
    const all = new Set([...recent, ...known.map((r) => r.month)])
    return [...all].sort((a, b) => b.localeCompare(a))
  }, [today, known])
  const search = useSearch({ from: '/payroll' })
  const tab = payrollTab(search.tab)
  const [fault, refuse] = useRefusal()
  const [reviewedIn, setReviewedIn] = useState<string | null>(null)
  const latest = known[0]?.month ?? monthKeyOf(today)
  const month = search.m && months.includes(search.m) ? search.m : latest
  const view = (next: Tab, m: string) => go({ to: '/payroll', search: payrollSearch(next, m === latest ? undefined : m), replace: true })
  const setTab = (next: Tab) => view(next, month)
  const run = runFor(book.runs, month)
  const detail = usePayrollRun(run?.id)
  const d = detail.data
  const stage = stageOfServer(run?.status)
  const reviewed = reviewedIn === month
  const step = nowStep(stage, reviewed)
  const name = monthName(month)

  const act = async (work: () => Promise<{ error: string | null }>, ok: ToastInput) => {
    const out = await work()
    if (out.error) throw new Refusal(out.error)
    toast(ok)
  }

  const start = async () => {
    if (!refuse(payrollRefusal(book, 'Starting a pay run', 'manage'))) return
    const out = await writes.createRun(month)
    if (refuse(out.error)) toast({ title: 'Run started', rec: name })
  }

  const approve = () => {
    if (!run || !d || !refuse(payrollRefusal(book, 'Approving payroll', 'approve'))) return
    const bounce = d.checks.filter((c) => c.blocks_bank_file).length
    ask({
      intent: 'check',
      title: `Approve ${name} payroll?`,
      body: `${rupees(d.totals.net)} to ${d.totals.people} people. After this the month is closed to edits and the figures are frozen as payslips. You may be asked to confirm it is you.${
        bounce ? ` ${bounce} ${bounce === 1 ? 'person has' : 'people have'} bank details that would bounce: their payslips are still made, but they are left out of the bank file.` : ''
      } The server refuses your approval if you have arrears or a reimbursement on this run; someone else has to approve it.`,
      facts: [
        ['People', String(d.totals.people)],
        [PAY_WORDS.paid, rupees(d.totals.net)],
      ],
      confirm: `Approve ${name} payroll`,
      cancel: 'Not yet',
      onConfirm: () => act(() => writes.approve(run.id, `Approve ${name} payroll`), { title: 'Payroll approved', rec: name, text: `${run.payslip_count} payslips are made. Publish them when the run looks right.` }),
    })
  }

  const publish = () => {
    if (!run || !refuse(payrollRefusal(book, 'Publishing payslips', 'publish'))) return
    ask({
      intent: 'check',
      title: `Publish ${run.payslip_count} payslips?`,
      body: `Everyone on the run sees their ${name} payslip in My pay straight away. Publishing waits for every payslip document to be ready. You may be asked to confirm it is you.`,
      facts: [['Documents ready', `${run.documents_ready} of ${run.payslip_count}`]],
      confirm: `Publish ${name} payslips`,
      cancel: 'Cancel',
      onConfirm: () => act(() => writes.publish(run.id, `Publish ${name} payslips`), { title: 'Payslips published', rec: name, text: `${run.payslip_count} payslips are out.` }),
    })
  }

  const finishReview = () => {
    setReviewedIn(month)
    toast({ title: 'Review finished', rec: name, text: 'Next: approve.', action: { label: 'Undo', on: () => setReviewedIn(null), undo: true } })
  }

  const press = () => (step === 'attendance' ? void start() : step === 'review' ? finishReview() : step === 'approve' ? approve() : step === 'publish' ? publish() : undefined)

  const exportRegister = async () => {
    if (!run) return
    const out = await writes.registerCsv(run.id)
    if (out.error || out.value === undefined) return void refuse(out.error ?? 'The export could not be read.')
    const file = `payroll-register-${month}.csv`
    downloadText(file, out.value)
    toast({ title: 'File saved', rec: file, text: `${Math.max(0, out.value.trim().split('\n').length - 1)} people` })
  }

  const closed = !run ? `${name} has no pay run yet. Start the run first.` : run.status !== 'draft' ? CLOSED_TO_EDITS : null

  const adjust = () => {
    if (!run || !d || !refuse(payrollRefusal(book, 'Adding an adjustment', 'manage'))) return
    openModal({
      title: 'Add an adjustment',
      body: (
        <AdjustForm
          runId={run.id}
          people={d.people}
          onDone={() => {
            closeModal()
            toast({ title: 'Adjustment added', rec: name })
          }}
          onCancel={closeModal}
        />
      ),
    })
  }

  const startOver = () => {
    if (!run || !refuse(payrollRefusal(book, 'Deleting a draft run', 'manage'))) return
    ask({
      intent: 'loss',
      title: `Start ${name} over?`,
      body: 'Nothing has been committed. The draft and its adjustments go, and you can start the month again.',
      confirm: 'Start over',
      cancel: 'Keep it',
      onConfirm: () => {
        setReviewedIn(null)
        return act(() => writes.deleteRun(run.id), { title: 'Draft deleted', rec: name })
      },
    })
  }

  const more: RowAction[] = [
    { label: 'Add an adjustment', refused: closed ?? (d ? null : 'The run is still loading.'), onSelect: adjust },
    { label: 'Export the register as CSV', refused: run ? null : `${name} has no pay run yet, so there is no register.`, onSelect: () => void exportRegister() },
    { label: 'Pay settings', onSelect: () => go({ to: '/settings/$section', params: { section: 'pay' } }) },
    { label: 'Start over', danger: true, refused: closed, onSelect: startOver },
  ]

  const [label] = run ? runStatus(run.status) : ['Not started']

  return (
    <>
      <PageHead
        band
        title="Payroll"
        sub={`${name} · ${label}${d ? ` · ${d.totals.people} people` : ''}`}
        actions={<Select label="Payroll month" className="w-44" value={month} onChange={(m) => view(tab, m)} options={months.map((m) => [m, monthName(m)] as const)} />}
        more={more}
        tabs={<Tabs id="payroll" tabs={PAYROLL_TABS.map((t): Tab | [Tab, null, string] => { const shown = reference ? undefined : MAIN_TAB_NAME[t]; return shown ? [t, null, shown] : t })} value={tab} onChange={setTab} />}
      />

      {book.unread.includes('runs') ? (
        <Banner tone="danger" title="Pay runs could not be read from the server">
          Reload to try again. Changes to payroll are off until they load.
        </Banner>
      ) : null}

      <Fault text={fault} />
      <TabPanel id="payroll" index={PAYROLL_TABS.indexOf(tab)}>
        {tab === 'Leaving employees' ? (
          <LeaversPanel />
        ) : tab === 'This month' ? (
          <RunPanel month={month} run={run} d={d} failed={detail.isError} stage={stage} reviewed={reviewed} register={() => setTab('Register')} action={<StepPrimary step={step} label={primaryLabel(step, true)} busy={busy || (!!run && !d)} onPress={press} />} />
        ) : !run ? (
          <Banner tone="info" title={`${name} has no pay run yet`}>
            Start the run on This month and its {tab === 'Register' ? 'register' : 'cost and filings'} show here.
          </Banner>
        ) : tab === 'Register' ? (
          <RegisterPanel run={run} />
        ) : (
          <CostPanel run={run} />
        )}
      </TabPanel>
    </>
  )
}
