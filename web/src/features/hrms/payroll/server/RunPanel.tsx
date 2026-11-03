import type { ToastInput } from '@/shared/ui/toasts'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Track } from '@/shared/ui/Track'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Inline, Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istDay } from '@/shared/lib/ist'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { monthName, rupees, runStatus, stepOf, warningsText } from '@/domain/payroll/payroll.map'
import { usePayrollRun, usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireRun } from '@/domain/payroll/payroll.api'
import { runSteps } from '@/features/hrms/payroll/runSteps'
import { AdjustForm } from './AdjustForm'

export function RunPanel({ month, run, setTab }: { month: string; run: WireRun; setTab: (t: 'Register' | 'Cost and statutory') => void }) {
  const go = useGo()
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const detail = usePayrollRun(run.id)
  const [label, , note] = runStatus(run.status)
  const step = stepOf(run.status)
  const d = detail.data
  const [fault, refuse] = useRefusal()
  const [draftFault, refuseDraft] = useRefusal()

  if (detail.isError) {
    return (
      <Banner tone="danger" title="This run could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  if (!d) return <Note top={12}>Loading {monthName(month)} from the server.</Note>

  const blockers = d.checks.filter((c) => c.blocks_bank_file)
  const t = d.totals

  const done = () => {
    closeModal()
    toast({ title: 'Adjustment added', rec: monthName(month) })
  }

  const act = async (work: () => Promise<{ error: string | null }>, ok: ToastInput) => {
    const out = await work()
    if (out.error) throw new Refusal(out.error)
    toast(ok)
  }

  const approve = () => {
    if (!refuse(payrollRefusal(book, 'Approving payroll', 'approve'))) return
    ask({
      intent: 'check',
      title: `Approve ${monthName(month)} payroll?`,
      body: `After this the month is closed to edits. The figures are frozen as payslips and cannot be changed. You may be asked to confirm it is you.${
        blockers.length ? ` ${blockers.length} ${blockers.length === 1 ? 'person has' : 'people have'} bank details that would bounce: their payslips are still produced, but they are left out of the bank file.` : ''
      } The server refuses your approval if you have arrears or a reimbursement on this run; someone else has to approve it.`,
      facts: [
        ['People', String(t.people)],
        ['Net', rupees(t.net)],
      ],
      confirm: `Approve ${monthName(month)} payroll`,
      cancel: 'Not yet',
      onConfirm: () => act(() => writes.approve(run.id, `Approve ${monthName(month)} payroll`), { title: 'Payroll approved', rec: monthName(month), text: `${run.payslip_count} payslips are made. Publish them when the run looks right.`, action: { label: 'View', quiet: true, on: () => setTab('Register') } }),
    })
  }

  const publish = () => {
    if (!refuse(payrollRefusal(book, 'Publishing payslips', 'publish'))) return
    ask({
      intent: 'check',
      title: `Publish ${run.payslip_count} payslips?`,
      body: `Every person on the run can see their ${monthName(month)} payslip from their own account, immediately. Publishing waits for every payslip document to be ready. You may be asked to confirm it is you.`,
      facts: [['Documents ready', `${run.documents_ready} of ${run.payslip_count}`]],
      confirm: `Publish ${monthName(month)} payslips`,
      cancel: 'Cancel',
      onConfirm: () => act(() => writes.publish(run.id, `Publish ${monthName(month)} payslips`), { title: 'Payslips published', rec: monthName(month), text: `${run.payslip_count} payslips are out.` }),
    })
  }

  const discard = () => {
    if (!refuseDraft(payrollRefusal(book, 'Deleting a draft run', 'manage'))) return
    ask({
      intent: 'loss',
      title: `Delete the ${monthName(month)} draft?`,
      body: 'Nothing has been committed. The draft and its adjustments go, and you can start the month again.',
      confirm: 'Delete the draft',
      cancel: 'Keep it',
      onConfirm: () => act(() => writes.deleteRun(run.id), { title: 'Draft deleted', rec: monthName(month) }),
    })
  }

  const adjust = () => {
    if (!refuseDraft(payrollRefusal(book, 'Adding an adjustment', 'manage'))) return
    openModal({ title: 'Add an adjustment', body: <AdjustForm runId={run.id} people={d.people} onDone={done} onCancel={closeModal} /> })
  }

  const remove = async (id: string) => {
    const out = await writes.unadjust(run.id, id)
    if (refuseDraft(out.error)) toast({ title: 'Adjustment removed', rec: monthName(month) })
  }

  const name = (id: string) => d.people.find((p) => p.staff_member_id === id)?.name ?? '—'
  const action: { text: string; go: () => void } | null = run.status === 'draft' ? { text: 'Approve payroll', go: approve } : run.status === 'approved' ? { text: 'Publish payslips', go: publish } : null

  return (
    <>
      <Fault text={fault} />
      <Banner tone={run.status === 'published' ? 'success' : run.status === 'approved' ? 'info' : 'warning'} title={`${monthName(month)} — ${label}`} action={action ? <Btn busy={busy} onClick={action.go}>{action.text}</Btn> : undefined}>
        {note}
        {run.approved_at ? ` Approved ${fmtDate(dayDate(istDay(new Date(run.approved_at))))}.` : ''}
        {d.live ? ' These figures are live.' : ''}
      </Banner>

      <Card padded top={16}>
        <Label>The month, step by step</Label>
        <Track label="Steps of the pay run" steps={runSteps(step)} />
      </Card>

      <Kpis style={{ marginTop: 16 }}>
        <Kpi title="On the payroll" value={t.people} tone={blockers.length ? 'bad' : undefined} detail={blockers.length ? `${blockers.length} would bounce at the bank` : 'all payable'} detailTone={blockers.length ? 'bad' : undefined} onClick={() => setTab('Register')} />
        <Kpi title="Gross earnings" value={rupees(t.gross)} detail="before deductions" onClick={() => setTab('Register')} />
        <Kpi title="Deductions" value={rupees(t.deductions)} valueTone="warn" detail={`PF ${rupees(t.pf_employee)} · TDS ${rupees(t.tds)}`} onClick={() => setTab('Cost and statutory')} />
        <Kpi title="Net payable" value={rupees(t.net)} valueTone="ok" detail={`to ${t.people} bank accounts`} onClick={() => setTab('Register')} />
      </Kpis>

      {d.checks.length ? (
        <>
          <SectionHead>Check these before approving — {d.checks.length}</SectionHead>
          <Card>
            <List bare>
              {d.checks.map((c) => (
                <ListItem
                  wrap
                  key={`${c.code}-${c.staff_member_id}`}
                  icon={<span className={`${c.blocks_bank_file ? 'text-destructive-strong' : 'text-warning-strong'} text-base`}>{c.blocks_bank_file ? '⚑' : '◷'}</span>}
                  title={c.name}
                  detail={c.detail}
                  right={
                    <Btn variant="outline" size="sm" aria-label={`Open ${c.name}`} onClick={() => go({ to: '/staff/$personId', params: { personId: c.staff_member_id } })}>
                      Open
                    </Btn>
                  }
                />
              ))}
            </List>
          </Card>
        </>
      ) : run.status === 'draft' ? (
        <Card padded top={16}>
          <Note margin={0}>Nothing to check — every person on the run has a salary, bank details and the numbers statutory returns need.</Note>
        </Card>
      ) : null}

      {d.people.some((p) => p.warnings.length) ? (
        <>
          <SectionHead>Warnings on payslips</SectionHead>
          <Card>
            <List bare>
              {d.people
                .filter((p) => p.warnings.length)
                .map((p) => (
                  <ListItem key={p.staff_member_id} icon={<span className="text-warning-strong text-base">◷</span>} title={p.name} detail={warningsText(p.warnings)} />
                ))}
            </List>
          </Card>
        </>
      ) : null}

      <SectionHead>Adjustments for this month</SectionHead>
      <Card padded>
        {d.adjustments.length ? (
          <List bare>
            {d.adjustments.map((a) => (
              <ListItem
                wrap
                key={a.id}
                title={name(a.staff_member_id)}
                detail={`${a.kind} — ${a.label}`}
                right={
                  <Inline gap={8}>
                    <span className="font-mono tabular-nums">{rupees(a.amount)}</span>
                    {run.status === 'draft' ? (
                      <Btn variant="outline" size="sm" busy={busy} aria-label={`Remove ${a.label} for ${name(a.staff_member_id)}`} onClick={() => void remove(a.id)}>
                        Remove
                      </Btn>
                    ) : null}
                  </Inline>
                }
              />
            ))}
          </List>
        ) : (
          <Note margin={0}>No arrears, reimbursements or one-off deductions on this run.</Note>
        )}
        <Fault text={draftFault} />
        {run.status === 'draft' ? (
          <Inline gap={8} className="mt-3.5">
            <Btn variant="outline" size="sm" busy={busy} onClick={adjust}>
              Add an adjustment
            </Btn>
            <Btn variant="outline" size="sm" busy={busy} onClick={discard}>
              Delete this draft
            </Btn>
          </Inline>
        ) : null}
      </Card>
    </>
  )
}
