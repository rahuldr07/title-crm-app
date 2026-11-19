import { useState } from 'react'
import { Fault } from '@/shared/ui/Fault'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { Btn } from '@/shared/ui/Button'
import { Checkbox, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { iso, parseIso, TZ2 } from '@/shared/lib/format'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useDepartments } from '@/domain/company/departments'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { ACCRUAL, COVER_MODE, adjustmentProblem, daysText, typeBody, typeProblem, type TypeInput } from '@/domain/leave/leave.map'
import { useStaff } from '@/domain/people/roster'
import type { AccrualCode, CoverModeCode, WireLeaveType } from '@/domain/leave/leave.api'

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function Shell({ fault, children, onCancel, onSend }: { fault: string | null; children: React.ReactNode; onCancel: () => void; onSend: () => void }) {
  const busy = useLeaveWritesPending()
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSend() }}>
      <Fault text={fault} />
      {children}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit busy={busy}>
          Save
        </Btn>
      </FormActions>
    </form>
  )
}

const blankType = (): TypeInput => ({ code: '', name: '', description: '', paid: true, half: true, document: false, documentAfter: '0', perYear: '0', accrual: 'none', carry: '0', encashable: false, compOff: false, expires: '' })

const typeInput = (t: WireLeaveType): TypeInput => ({
  code: t.code,
  name: t.name,
  description: t.description ?? '',
  paid: t.paid,
  half: t.half_day_allowed,
  document: t.requires_document,
  documentAfter: String(t.document_after_days),
  perYear: daysText(t.days_per_year),
  accrual: t.accrual,
  carry: daysText(t.carry_forward_cap),
  encashable: t.encashable,
  compOff: t.is_comp_off,
  expires: t.expires_after_days === null ? '' : String(t.expires_after_days),
})

export function TypeForm({ type, onDone, onCancel }: { type: WireLeaveType | null; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useLeaveWrites()
  const [v, setV] = useState<TypeInput>(type ? typeInput(type) : blankType())
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof TypeInput>(k: K, x: TypeInput[K]) => setV((p) => ({ ...p, [k]: x }))
  const driven = type?.code === 'paid' && type.accrual === 'monthly'
  const send = async () => {
    const problem = typeProblem(v, type !== null)
    if (problem) return setFault(problem)
    const { days_per_year, ...rest } = typeBody(v)
    const body = driven || days_per_year === undefined ? rest : { ...rest, days_per_year }
    const out = type ? await writes.changeType(type.id, body) : await writes.addType({ ...body, code: v.code.trim(), name: v.name.trim(), is_comp_off: v.compOff })
    if (out.error) return setFault(out.error)
    onDone({ title: type ? 'Leave type updated' : 'Leave type added', rec: v.name.trim() })
  }
  return (
    <Shell fault={fault} onCancel={onCancel} onSend={() => void send()}>
      <Fields>
        {type ? null : (
          <Field label="Code (lower case, no spaces)">
            <Input label="Code" value={v.code} onChange={(e) => set('code', e.target.value)} mono />
          </Field>
        )}
        <Field label="Name">
          <Input label="Name" value={v.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Description" wide>
          <Textarea label="Description" value={v.description} onChange={(e) => set('description', e.target.value)} />
        </Field>
        <Field label="Days per year" hint={driven ? 'Set by Leave days per month in the policy.' : undefined}>
          <Input label="Days per year" value={v.perYear} onChange={(e) => set('perYear', e.target.value)} mono readOnly={driven} />
        </Field>
        <Field label="How it is earned">
          <Select label="How it is earned" value={v.accrual} onChange={(x) => set('accrual', x)} options={(Object.keys(ACCRUAL) as AccrualCode[]).map((k) => [k, ACCRUAL[k]] as const)} />
        </Field>
        <Field label="Carry forward up to (days)">
          <Input label="Carry forward" value={v.carry} onChange={(e) => set('carry', e.target.value)} mono />
        </Field>
        <Field label="Document needed after (days)">
          <Input label="Document needed after" value={v.documentAfter} onChange={(e) => set('documentAfter', e.target.value)} mono />
        </Field>
        <Field label="Rules" wide>
          <span className="flex flex-wrap gap-4">
            <Checkbox label="Paid" checked={v.paid} onChange={(e) => set('paid', e.target.checked)} />
            <Checkbox label="Half days allowed" checked={v.half} onChange={(e) => set('half', e.target.checked)} />
            <Checkbox label="Needs a document" checked={v.document} onChange={(e) => set('document', e.target.checked)} />
            <Checkbox label="Can be paid out" checked={v.encashable} onChange={(e) => set('encashable', e.target.checked)} />
            {type ? null : <Checkbox label="Compensatory (earned by working a rest day)" checked={v.compOff} onChange={(e) => set('compOff', e.target.checked)} />}
          </span>
        </Field>
        {v.compOff ? (
          <Field label="Use within (days)">
            <Input label="Use within" value={v.expires} onChange={(e) => set('expires', e.target.value)} mono />
          </Field>
        ) : null}
      </Fields>
    </Shell>
  )
}

export function CoverRuleForm({ onDone, onCancel }: { onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useLeaveWrites()
  const depts = useDepartments()
  const [dept, setDept] = useState(depts.find((d) => d.id)?.id ?? '')
  const [min, setMin] = useState('')
  const [mode, setMode] = useState<CoverModeCode | 'inherit'>('inherit')
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    if (!dept) return setFault('Choose a department.')
    if (min.trim() && !/^\d{1,4}$/.test(min.trim())) return setFault('Minimum cover is a whole number of people, or leave it empty to follow the company.')
    const out = await writes.cover({ department_id: dept, ...(min.trim() ? { minimum_cover: Number(min) } : {}), ...(mode === 'inherit' ? {} : { cover_mode: mode }) })
    if (out.error) return setFault(out.error)
    onDone({ title: min.trim() || mode !== 'inherit' ? 'Department rule saved' : 'Department follows the company rule again', rec: depts.find((d) => d.id === dept)?.n ?? 'Department' })
  }
  return (
    <Shell fault={fault} onCancel={onCancel} onSend={() => void send()}>
      <Fields>
        <Field label="Department">
          <Select label="Department" value={dept} onChange={setDept} options={depts.filter((d) => d.id).map((d) => [d.id ?? '', d.n] as const)} />
        </Field>
        <Field label="Minimum working (empty follows the company)">
          <Input label="Minimum working" value={min} onChange={(e) => setMin(e.target.value)} mono />
        </Field>
        <Field label="When cover falls short">
          <Select label="When cover falls short" value={mode} onChange={(x) => setMode(x)} options={[['inherit', 'Follow the company'], ...(Object.keys(COVER_MODE) as CoverModeCode[]).map((k) => [k, COVER_MODE[k][0]] as const)]} />
        </Field>
      </Fields>
      <Note top={8}>Saving with both left on “follow the company” removes the department’s own rule.</Note>
    </Shell>
  )
}

export function AdjustForm({ onDone, onCancel }: { onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useLeaveWrites()
  const book = useLeaveBook()
  const staff = useStaff()
  const tracked = book.types.filter((t) => !t.is_comp_off && t.accrual !== 'none')
  const [v, setV] = useState({ who: staff[0]?.id ?? '', typeId: tracked[0]?.id ?? '', day: '', days: '', reason: '' })
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const problem = adjustmentProblem(v)
    if (problem) return setFault(problem)
    const out = await writes.adjust({ staff_member_id: v.who, leave_type_id: v.typeId, effective_on: v.day, days: v.days.trim(), reason: v.reason.trim() })
    if (out.error) return setFault(out.error)
    onDone({ title: 'Balance adjusted', rec: staff.find((p) => p.id === v.who)?.n ?? 'Balance' })
  }
  return (
    <Shell fault={fault} onCancel={onCancel} onSend={() => void send()}>
      <Fields>
        <Field label="Whose balance">
          <Select label="Whose balance" value={v.who} onChange={(x) => setV((p) => ({ ...p, who: x }))} options={staff.map((p) => [p.id, p.n] as const)} />
        </Field>
        <Field label="Kind of leave">
          <Select label="Kind of leave" value={v.typeId} onChange={(x) => setV((p) => ({ ...p, typeId: x }))} options={tracked.map((t) => [t.id, t.name] as const)} />
        </Field>
        <Field label="Takes effect">
          <DatePicker label="Takes effect" zone={TZ2} value={v.day ? parseIso(v.day) : null} onChange={(d) => setV((p) => ({ ...p, day: d ? iso(d) : '' }))} />
        </Field>
        <Field label="Days to add or take away">
          <Input label="Days to add or take away" value={v.days} onChange={(e) => setV((p) => ({ ...p, days: e.target.value }))} mono placeholder="2 or -1.5" />
        </Field>
        <Field label="Why" wide>
          <Textarea label="Why" value={v.reason} onChange={(e) => setV((p) => ({ ...p, reason: e.target.value }))} />
        </Field>
      </Fields>
    </Shell>
  )
}

