import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Checkbox, Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DetailRow } from '@/shared/ui/DetailList'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Inline, Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useStaff } from '@/domain/people/roster'
import { payrollRefusal, usePayrollBook } from '@/domain/payroll/payrollBook'
import { gratuityNote, num, settlementBody, settlementProblem, settlementStatus, signedRupees, type EntryInput } from '@/domain/payroll/payroll.map'
import { usePayrollSettlements, usePayrollWritesPending, useSettlementPreview } from '@/domain/payroll/usePayrollServer'
import { usePayrollWrites } from '@/shared/editors/usePayrollWrites'
import type { WireSettlement } from '@/domain/payroll/payroll.api'
import { fmtDate } from '@/shared/lib/format'
import { dayDate, istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'

function EntryRows({ title, list, onChange }: { title: string; list: EntryInput[]; onChange: (next: EntryInput[]) => void }) {
  const set = (i: number, patch: Partial<EntryInput>) => onChange(list.map((e, at) => (at === i ? { ...e, ...patch } : e)))
  return (
    <>
      {list.map((e, i) => (
        <Fields key={i}>
          <Field label={`${title} ${i + 1}`}>
            <Input field label={`${title} ${i + 1}`} value={e.label} onChange={(x) => set(i, { label: x.target.value })} />
          </Field>
          <Field label={`${title} ${i + 1} amount`}>
            <Input field label={`${title} ${i + 1} amount`} mono value={e.amount} onChange={(x) => set(i, { amount: x.target.value })} />
          </Field>
        </Fields>
      ))}
      <Btn variant="outline" size="sm" onClick={() => onChange([...list, { label: '', amount: '' }])}>
        Add {title.toLowerCase()}
      </Btn>
    </>
  )
}

function Lines({ s }: { s: WireSettlement }) {
  return (
    <>
      {s.lines.map((l, i) => (
        <DetailRow key={`${l.code}-${i}`} label={l.label} value={<b className={`font-mono tabular-nums ${num(l.amount) < 0 ? 'text-warning-text' : ''}`}>{signedRupees(l.amount)}</b>} />
      ))}
      <Inline align={false} justify="space-between" className="pt-3 pb-0 px-0 text-base">
        <b>Payable</b>
        <b className="font-mono tabular-nums text-success-text">{signedRupees(s.net)}</b>
      </Inline>
      <Note top={10}>{gratuityNote(s.gratuity)}</Note>
      {s.salary_in_run ? <Note top={6}>This month’s salary is already in a pay run, so it is not counted again here.</Note> : null}
    </>
  )
}

function NewSettlement({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const staff = useStaff()
  const writes = usePayrollWrites()
  const leaving = staff.filter((p) => p.srv && p.srv.status !== 'active')
  const [staffId, setStaffId] = useState(leaving[0]?.id ?? '')
  const [lastDay, setLastDay] = useState(leaving[0]?.srv?.left ?? istDay(wallNow()))
  const [fixedTerm, setFixedTerm] = useState(false)
  const [recoveries, setRecoveries] = useState<EntryInput[]>([])
  const [additions, setAdditions] = useState<EntryInput[]>([])
  const [fault, setFault] = useState<string | null>(null)
  const input = { staffId, lastDay, fixedTerm, recoveries, additions }
  const bad = settlementProblem(input)
  const preview = useSettlementPreview(bad ? null : settlementBody(input))
  const send = async () => {
    if (bad) return setFault(bad)
    const out = await writes.settle(settlementBody(input))
    if (out.error) return setFault(out.error)
    onDone()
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
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      {leaving.length ? (
        <Fields>
          <Field label="Who is leaving" wide>
            <Select
              field
              label="Who is leaving"
              value={staffId}
              onChange={(v) => {
                setStaffId(v)
                const left = leaving.find((p) => p.id === v)?.srv?.left
                if (left) setLastDay(left)
              }}
              options={leaving.map((p) => [p.id, p.n] as const)}
            />
          </Field>
          <Field label="Last working day">
            <Input field label="Last working day" type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} />
          </Field>
          <Field label="Fixed-term contract" layout="wrap">
            <Checkbox field checked={fixedTerm} onChange={(e) => setFixedTerm(e.target.checked)} />
          </Field>
        </Fields>
      ) : (
        <Note size="body">Nobody is on notice or has left. Mark someone as on notice on their page under People, and they appear here.</Note>
      )}
      <EntryRows title="Recovery" list={recoveries} onChange={setRecoveries} />
      <EntryRows title="Addition" list={additions} onChange={setAdditions} />
      {preview.data ? (
        <Card padded top={14}>
          <Lines s={preview.data} />
        </Card>
      ) : preview.isError ? (
        <Note top={12}>The server could not work this settlement out. {preview.error instanceof Error ? preview.error.message : ''}</Note>
      ) : null}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit disabled={!leaving.length} why="No one has left, so there is no one to settle.">
          Save draft
        </Btn>
      </FormActions>
    </form>
  )
}

function PayForm({ day0, fault0, onPay, onCancel }: { day0: string; fault0: string | null; onPay: (day: string) => Promise<void>; onCancel: () => void }) {
  const [day, setDay] = useState(day0)
  const [fault, setFault] = useState<string | null>(fault0)
  const send = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setFault('Choose the day it was paid.')
    await onPay(day)
  }
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      <Fault text={fault} />
      <Fields>
        <Field label="Paid on">
          <Input field label="Paid on" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit>Mark paid</Btn>
      </FormActions>
    </form>
  )
}

export function LeaversPanel() {
  const book = usePayrollBook()
  const writes = usePayrollWrites()
  const busy = usePayrollWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const q = usePayrollSettlements(book.caps.view)
  const [fault, refuse] = useRefusal()

  const saved = () => {
    closeModal()
    toast({ title: 'Settlement saved as a draft', text: 'Approve it when the figures look right.' })
  }
  const start = () => {
    if (!refuse(payrollRefusal(book, 'Settling a leaver', 'manage'))) return
    openModal({ title: 'Full and final settlement', body: <NewSettlement onDone={saved} onCancel={closeModal} /> })
  }
  const run = async (work: () => Promise<{ error: string | null }>, ok: ToastSpec) => {
    const out = await work()
    if (refuse(out.error)) toast(ok)
  }
  const openPay = (s: WireSettlement, day: string, fault: string | null) =>
    openModal({
      title: 'Mark the settlement paid',
      body: (
        <PayForm
          day0={day}
          fault0={fault}
          onCancel={closeModal}
          onPay={async (chosen) => {
            const out = await writes.paySettlement(s.id as string, chosen, `Mark ${s.name}’s settlement paid`)
            if (out.error) return openPay(s, chosen, out.error)
            closeModal()
            toast({ title: 'Settlement marked paid', rec: s.name })
          }}
        />
      ),
    })
  const pay = (s: WireSettlement) => {
    if (!refuse(payrollRefusal(book, 'Paying a settlement', 'manage'))) return
    openPay(s, istDay(wallNow()), null)
  }

  if (q.isError) {
    return (
      <Banner tone="danger" title="Settlements could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const list = q.data
  if (!list) return <Note top={12}>Loading settlements from the server.</Note>

  return (
    <>
      <Fault text={fault} />
      <Inline gap={8} className="mb-3">
        <Btn busy={busy} onClick={start}>
          New settlement
        </Btn>
      </Inline>
      {list.length ? (
        list.map((s) => {
          const [label, kind] = settlementStatus(s.status)
          return (
            <Card padded bottom="var(--space-3)" key={s.id ?? s.staff_member_id}>
              <Inline align={false} justify="space-between" className="pb-3">
                <div>
                  <b className="text-base">{s.name}</b>
                  <div className="text-13 text-ink2">Last day {fmtDate(dayDate(s.last_working_on))} IST{s.paid_on ? ` · paid ${fmtDate(dayDate(s.paid_on))} IST` : ''}</div>
                </div>
                <Chip kind={kind}>{label}</Chip>
              </Inline>
              <Lines s={s} />
              {s.id ? (
                <Inline gap={8} className="mt-3.5">
                  {s.status === 'draft' ? (
                    <>
                      <Btn size="sm" busy={busy} onClick={() => void run(() => writes.approveSettlement(s.id as string, `Approve ${s.name}’s settlement`), { title: 'Settlement approved', rec: s.name })}>
                        Approve
                      </Btn>
                      <Btn variant="outline" size="sm" busy={busy} onClick={() => void run(() => writes.discard(s.id as string), { title: 'Draft discarded', rec: s.name })}>
                        Discard
                      </Btn>
                    </>
                  ) : null}
                  {s.status === 'approved' ? (
                    <Btn size="sm" busy={busy} onClick={() => pay(s)}>
                      Mark paid
                    </Btn>
                  ) : null}
                </Inline>
              ) : null}
            </Card>
          )
        })
      ) : (
        <Card padded>
          <Note size="body" margin={0}>
            No one has been settled yet. When someone is on notice or has left, their full and final is worked out here from their joining date, leave balance and anything owed, not on a spreadsheet.
          </Note>
        </Card>
      )}
    </>
  )
}
