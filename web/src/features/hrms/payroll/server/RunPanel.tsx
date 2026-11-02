import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Input, Select } from '@/shared/ui/Controls'
import { Rows } from '@/shared/ui/DetailList'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Inline, Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istDay } from '@/shared/lib/ist'
import { RUNSTEPS } from '@/data/hrms'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { moneyProblem, monthName, rupees, runStatus, stepOf } from '@/domain/payroll/payroll.map'
import { usePayrollRun, usePayrollWritesPending } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { AdjustmentKind, WireRun, WireSlipSummary } from '@/domain/payroll/payroll.api'

const KINDS: [AdjustmentKind, string][] = [
  ['arrears', 'Arrears (added to earnings)'],
  ['reimbursement', 'Reimbursement (paid on top, untaxed)'],
  ['deduction', 'Deduction (taken from pay)'],
]

function AdjustForm({ runId, people, onDone, onCancel }: { runId: string; people: WireSlipSummary[]; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = usePayrollWrites()
  const [who, setWho] = useState(people[0]?.staff_member_id ?? '')
  const [kind, setKind] = useState<AdjustmentKind>('arrears')
  const [label, setLabel] = useState('')
  const [amount, setAmount] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!who) return setFault('Choose the person.')
    if (!label.trim()) return setFault('Say what it is for.')
    const bad = moneyProblem(amount, 'The amount')
    if (bad) return setFault(bad)
    const out = await writes.adjust(runId, { staff_member_id: who, kind, label: label.trim(), amount: amount.trim() })
    if (out.error) return setFault(out.error)
    onDone('Adjustment added')
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {fault ? (
        <div role="alert">
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        <Field label="Person" wide>
          <Select field label="Person" value={who} onChange={setWho} options={people.map((p) => [p.staff_member_id, p.name] as const)} />
        </Field>
        <Field label="Kind" wide>
          <Select<AdjustmentKind> field label="Kind" value={kind} onChange={setKind} options={KINDS} />
        </Field>
        <Field label="What it is for">
          <Input field label="What it is for" value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Amount in rupees">
          <Input field label="Amount in rupees" mono value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Add</Btn>
      </FormActions>
    </form>
  )
}

export function RunPanel({ month, run, setTab }: { month: string; run: WireRun; setTab: (t: 'Register' | 'Cost and statutory') => void }) {
  const go = useGo()
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const detail = usePayrollRun(run.id)
  const [label, , note] = runStatus(run.status)
  const step = stepOf(run.status)
  const d = detail.data

  if (detail.isError) {
    return (
      <Banner kind="d" icon="⚑" title="This run could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  if (!d) return <Note top={12}>Loading {monthName(month)} from the server.</Note>

  const blockers = d.checks.filter((c) => c.blocks_bank_file)
  const t = d.totals

  const done = (m: string) => {
    closeModal()
    toast(m)
  }

  const act = async (work: () => Promise<{ error: string | null }>, ok: string) => {
    const out = await work()
    closeModal()
    toast(out.error ?? ok)
  }

  const approve = () => {
    const refused = payrollRefusal(book, 'Approving payroll', 'approve')
    if (refused) return toast(refused)
    openModal({
      title: `Approve ${monthName(month)} payroll?`,
      body: (
        <>
          <Banner kind="d" icon="⚑" title="After this the month is closed to edits" margin="0 0 12px">
            {t.people} people, {rupees(t.net)} net. The figures are frozen as payslips and cannot be changed. You will be asked to confirm it is you.
          </Banner>
          {blockers.length ? (
            <Note plain size="body">
              <b>{blockers.length}</b> {blockers.length === 1 ? 'person has' : 'people have'} bank details that would bounce. Their payslips are still produced, but they are left out of the bank file.
            </Note>
          ) : null}
          <Note>Someone who is paid on this run cannot approve it alone. The server refuses an approval of your own pay.</Note>
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Not yet
          </Btn>
          <Btn onClick={() => void act(() => writes.approve(run.id), `${monthName(month)} approved`)}>Approve</Btn>
        </>
      ),
    })
  }

  const publish = () => {
    const refused = payrollRefusal(book, 'Publishing payslips', 'publish')
    if (refused) return toast(refused)
    openModal({
      title: `Publish ${run.payslip_count} payslips?`,
      body: (
        <>
          <Note plain size="body">
            Every person on the run can see their {monthName(month)} payslip from their own account, immediately.
          </Note>
          <Note>
            {run.documents_ready} of {run.payslip_count} payslip documents are ready. Publishing waits for all of them.
          </Note>
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn onClick={() => void act(() => writes.publish(run.id), `${monthName(month)} published`)}>Publish</Btn>
        </>
      ),
    })
  }

  const discard = () => {
    const refused = payrollRefusal(book, 'Deleting a draft run', 'manage')
    if (refused) return toast(refused)
    openModal({
      title: `Delete the ${monthName(month)} draft?`,
      body: <Note plain size="body">Nothing has been committed. The draft and its adjustments go, and you can start the month again.</Note>,
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Keep it
          </Btn>
          <Btn variant="destructive" onClick={() => void act(() => writes.deleteRun(run.id), 'Draft deleted')}>
            Delete
          </Btn>
        </>
      ),
    })
  }

  const adjust = () => {
    const refused = payrollRefusal(book, 'Adding an adjustment', 'manage')
    if (refused) return toast(refused)
    openModal({ title: 'Add an adjustment', body: <AdjustForm runId={run.id} people={d.people} onDone={done} onCancel={closeModal} /> })
  }

  const remove = async (id: string) => {
    const out = await writes.unadjust(run.id, id)
    toast(out.error ?? 'Adjustment removed')
  }

  const name = (id: string) => d.people.find((p) => p.staff_member_id === id)?.name ?? '—'
  const action: { text: string; go: () => void } | null = run.status === 'draft' ? { text: 'Approve payroll', go: approve } : run.status === 'approved' ? { text: 'Publish payslips', go: publish } : null

  return (
    <>
      <Banner kind={run.status === 'published' ? 'v' : run.status === 'approved' ? 'b' : 'r'} icon={run.status === 'published' ? '✓' : '◷'} title={`${monthName(month)} — ${label}`} actions={action ? <Btn busy={busy} onClick={action.go}>{action.text}</Btn> : undefined}>
        {note}
        {run.approved_at ? ` Approved ${fmtDate(dayDate(istDay(new Date(run.approved_at))))}.` : ''}
        {d.live ? ' These figures are live.' : ''}
      </Banner>

      <Card padded top={16}>
        <Label>The month, step by step</Label>
        <Inline align={false} gap={0} wrap className="mt-3">
          {RUNSTEPS.map((s, i) => {
            const was = i < step
            const nowAt = i === step
            return (
              <Press key={s[0]} className={`step ${was ? 'done' : nowAt ? 'now' : ''}`} label={`${s[0]}, ${was ? 'done' : nowAt ? 'the current step' : 'not yet'} — ${s[1]}`} onClick={() => setTab('Register')}>
                <span className="sh">
                  <span className="sn">{was ? '✓' : i + 1}</span>
                  <b className="text-body" style={{ color: was || nowAt ? 'var(--foreground)' : 'var(--gr)' }}>
                    {s[0]}
                  </b>
                </span>
                <span className="gr sd2">{s[1]}</span>
              </Press>
            )
          })}
        </Inline>
      </Card>

      <Kpis style={{ marginTop: 16 }}>
        <Kpi title="On the payroll" value={t.people} tone={blockers.length ? 'alert' : undefined} detail={blockers.length ? <span className="bad">{blockers.length} would bounce at the bank</span> : 'all payable'} onClick={() => setTab('Register')} />
        <Kpi title="Gross earnings" value={rupees(t.gross)} detail="before deductions" onClick={() => setTab('Register')} />
        <Kpi title="Deductions" value={<span className="warn">{rupees(t.deductions)}</span>} detail={`PF ${rupees(t.pf_employee)} · TDS ${rupees(t.tds)}`} onClick={() => setTab('Cost and statutory')} />
        <Kpi title="Net payable" value={<span className="ok">{rupees(t.net)}</span>} detail={`to ${t.people} bank accounts`} onClick={() => setTab('Register')} />
      </Kpis>

      {d.checks.length ? (
        <>
          <SectionHead>Check these before approving — {d.checks.length}</SectionHead>
          <Card>
            <Rows bare>
              {d.checks.map((c) => (
                <div className="rw" key={`${c.code}-${c.staff_member_id}`}>
                  <span className={`${c.blocks_bank_file ? 'bad' : 'warn'} text-lead`}>{c.blocks_bank_file ? '⚑' : '◷'}</span>
                  <span>
                    <b>{c.name}</b>
                    <div className="sd">{c.detail}</div>
                  </span>
                  <span>
                    <Btn variant="outline" size="sm" onClick={() => go({ to: '/staff/$personId', params: { personId: c.staff_member_id } })}>
                      Open
                    </Btn>
                  </span>
                </div>
              ))}
            </Rows>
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
            <Rows bare>
              {d.people
                .filter((p) => p.warnings.length)
                .map((p) => (
                  <div className="rw" key={p.staff_member_id}>
                    <span className="warn text-lead">◷</span>
                    <span>
                      <b>{p.name}</b>
                      <div className="sd">{p.warnings.join(' ')}</div>
                    </span>
                    <span />
                  </div>
                ))}
            </Rows>
          </Card>
        </>
      ) : null}

      <SectionHead>Adjustments for this month</SectionHead>
      <Card padded>
        {d.adjustments.length ? (
          <Rows bare>
            {d.adjustments.map((a) => (
              <div className="rw" key={a.id}>
                <span className="gr">·</span>
                <span>
                  <b>{name(a.staff_member_id)}</b>
                  <div className="sd">
                    {a.kind} — {a.label}
                  </div>
                </span>
                <span className="mono">
                  {rupees(a.amount)}{' '}
                  {run.status === 'draft' ? (
                    <Btn variant="outline" size="sm" busy={busy} aria-label={`Remove ${a.label} for ${name(a.staff_member_id)}`} onClick={() => void remove(a.id)}>
                      Remove
                    </Btn>
                  ) : null}
                </span>
              </div>
            ))}
          </Rows>
        ) : (
          <Note margin={0}>No arrears, reimbursements or one-off deductions on this run.</Note>
        )}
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
