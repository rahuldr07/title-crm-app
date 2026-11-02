import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead } from '@/shared/ui/Card'
import { Checkbox, Input, Select, Textarea } from '@/shared/ui/Controls'
import { Row, Rows } from '@/shared/ui/DetailList'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useUi } from '@/shared/ui/UiProvider'
import { useDepartments } from '@/domain/company/departments'
import { leaveRefusal, useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { ACCRUAL, COVER_MODE, adjustmentProblem, daysText, offDays, policyBody, policyInput, policyProblem, typeBody, typeProblem, WEEKDAY_BITS, type PolicyInput, type TypeInput } from '@/domain/leave/leave.map'
import { useStaff } from '@/domain/people/roster'
import type { AccrualCode, CoverModeCode, WireLeavePolicy, WireLeaveType } from '@/domain/leave/leave.api'
import { blockedBy } from '@/shared/lib/buttonProps'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function Shell({ fault, children, onCancel, onSend }: { fault: string | null; children: React.ReactNode; onCancel: () => void; onSend: () => void }) {
  const busy = useLeaveWritesPending()
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSend() }}>
      {fault ? (
        <div role="alert">
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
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

function PolicyForm({ now, onDone, onCancel }: { now: WireLeavePolicy; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = useLeaveWrites()
  const [v, setV] = useState<PolicyInput>(policyInput(now))
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof PolicyInput>(k: K, x: PolicyInput[K]) => setV((p) => ({ ...p, [k]: x }))
  const text = (k: keyof PolicyInput, label: string) => (
    <Field label={label}>
      <Input label={label} value={String(v[k])} onChange={(e) => set(k, e.target.value as never)} mono />
    </Field>
  )
  const send = async () => {
    const problem = policyProblem(v)
    if (problem) return setFault(problem)
    const out = await writes.policy(policyBody(v, now.version))
    if (out.error) return setFault(out.error)
    onDone('Leave policy saved')
  }
  return (
    <Shell fault={fault} onCancel={onCancel} onSend={() => void send()}>
      <Fields>
        <Field label="Leave year starts in">
          <Select label="Leave year starts in" value={v.yearStart} onChange={(x) => set('yearStart', x)} options={MONTHS.map((m, i) => [String(i + 1), m] as const)} />
        </Field>
        {text('notice', 'Notice expected (days)')}
        {text('longest', 'Longest request (days)')}
        {text('backdate', 'File after the fact (days)')}
        {text('cover', 'Minimum people working in a department')}
        <Field label="When cover would fall short">
          <Select label="When cover would fall short" value={v.mode} onChange={(x) => set('mode', x)} options={(Object.keys(COVER_MODE) as CoverModeCode[]).map((k) => [k, COVER_MODE[k][0]] as const)} />
        </Field>
        <Field label="Weekly offs" wide>
          <span className="flex flex-wrap gap-4">
            {WEEKDAY_BITS.map((d, i) => (
              <Checkbox key={d} label={d} checked={v.offs[i] ?? false} onChange={(e) => set('offs', v.offs.map((x, j) => (j === i ? e.target.checked : x)))} />
            ))}
          </span>
        </Field>
        <Field label="Counting days" wide>
          <span className="flex flex-wrap gap-4">
            <Checkbox label="Skip weekly offs" checked={v.excludeOffs} onChange={(e) => set('excludeOffs', e.target.checked)} />
            <Checkbox label="Skip holidays" checked={v.excludeHolidays} onChange={(e) => set('excludeHolidays', e.target.checked)} />
            <Checkbox label="Allow half days" checked={v.half} onChange={(e) => set('half', e.target.checked)} />
          </span>
        </Field>
        {text('threshold', 'Pattern: absences that raise a flag')}
        {text('window', 'Pattern: look back (days)')}
        {text('maxDays', 'Pattern: longest absence counted (days)')}
        {text('compHalf', 'Half compensatory day needs (minutes worked)')}
        {text('compFull', 'Full compensatory day needs (minutes worked)')}
      </Fields>
    </Shell>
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

function TypeForm({ type, onDone, onCancel }: { type: WireLeaveType | null; onDone: (m: string) => void; onCancel: () => void }) {
  const writes = useLeaveWrites()
  const [v, setV] = useState<TypeInput>(type ? typeInput(type) : blankType())
  const [fault, setFault] = useState<string | null>(null)
  const set = <K extends keyof TypeInput>(k: K, x: TypeInput[K]) => setV((p) => ({ ...p, [k]: x }))
  const send = async () => {
    const problem = typeProblem(v, type !== null)
    if (problem) return setFault(problem)
    const body = typeBody(v)
    const out = type ? await writes.changeType(type.id, body) : await writes.addType({ ...body, code: v.code.trim(), name: v.name.trim(), is_comp_off: v.compOff })
    if (out.error) return setFault(out.error)
    onDone(type ? 'Leave type updated' : 'Leave type added')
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
        <Field label="Days per year">
          <Input label="Days per year" value={v.perYear} onChange={(e) => set('perYear', e.target.value)} mono />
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

function CoverRuleForm({ onDone, onCancel }: { onDone: (m: string) => void; onCancel: () => void }) {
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
    onDone(min.trim() || mode !== 'inherit' ? 'Department rule saved' : 'Department follows the company rule again')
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

function AdjustForm({ onDone, onCancel }: { onDone: (m: string) => void; onCancel: () => void }) {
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
    onDone('Balance adjusted')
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
        <Field label="Takes effect (YYYY-MM-DD)">
          <Input label="Takes effect" value={v.day} onChange={(e) => setV((p) => ({ ...p, day: e.target.value }))} mono placeholder="2026-10-14" />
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

export function PolicyPanel() {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const refused = leaveRefusal(book, 'Changing the leave policy', 'manage', 'policy')
  const p = book.policy
  const done = (m: string) => {
    closeModal()
    toast(m)
  }
  const open = (title: string, body: React.ReactNode) => openModal({ title, body })

  return (
    <>
      <Card>
        <CardHead title="The rules every request is judged against" actions={<Btn size="sm" {...blockedBy(refused, !p && 'The policy has not loaded yet.')} onClick={() => p && open('Leave policy', <PolicyForm now={p} onDone={done} onCancel={closeModal} />)}>Change</Btn>} />
        {p ? (
          <Rows bare>
            <Row title="Leave year starts" right={<span className="mono">{MONTHS[p.year_start_month - 1]}</span>} />
            <Row title="Notice expected" right={<span className="mono">{p.notice_days} days</span>} />
            <Row title="Longest request" right={<span className="mono">{p.longest_request_days} days</span>} />
            <Row title="Filing after the fact" right={<span className="mono">{p.backdate_days} days</span>} />
            <Row title="Minimum working per department" detail={COVER_MODE[p.cover_mode][1]} right={<span className="mono">{p.minimum_cover} · {COVER_MODE[p.cover_mode][0]}</span>} />
            <Row title="Weekly offs" right={<span className="mono">{offDays(p.weekly_off_mask).join(', ') || 'none'}</span>} />
            <Row title="Half days" right={<span className="mono">{p.allows_half_days ? 'allowed' : 'not allowed'}</span>} />
            <Row title="Absence pattern flag" detail={`${p.pattern_threshold} absences of up to ${p.pattern_max_days} days in ${p.pattern_window_days} days`} />
            <Row title="Compensatory day needs" right={<span className="mono">{p.comp_half_minutes} min half · {p.comp_full_minutes} min full</span>} />
          </Rows>
        ) : (
          <Note>The policy could not be read from the server.</Note>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Kinds of leave" actions={<span className="flex gap-2"><Btn size="sm" variant="outline" {...blockedBy(refused, book.types.length > 0 && 'Defaults can only be installed on an empty list.')} busy={busy} onClick={() => void writes.defaults().then((o) => toast(o.error ?? 'Default kinds of leave added'))}>Install defaults</Btn><Btn size="sm" {...blockedBy(refused)} onClick={() => open('Add a kind of leave', <TypeForm type={null} onDone={done} onCancel={closeModal} />)}>＋ Add</Btn></span>} />
        {book.types.length ? (
          <Rows bare>
            {book.types.map((t) => (
              <Row
                key={t.id}
                title={t.name}
                detail={`${t.is_comp_off ? 'Earned by working a rest day' : `${daysText(t.days_per_year)} days a year, ${ACCRUAL[t.accrual].toLowerCase()}`} · ${t.paid ? 'paid' : 'unpaid'}${t.in_use ? ' · in use' : ''}`}
                right={
                  <span className="flex gap-2">
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => open('Edit kind of leave', <TypeForm type={t} onDone={done} onCancel={closeModal} />)}>
                      Edit
                    </Btn>
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => void writes.retireType(t.id).then((o) => toast(o.error ?? `${t.name} retired`))}>
                      Retire
                    </Btn>
                  </span>
                }
              />
            ))}
          </Rows>
        ) : (
          <Note>No kinds of leave exist yet. Install the defaults, or add your own.</Note>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Department cover rules" actions={<Btn size="sm" {...blockedBy(refused)} onClick={() => open('Department cover rule', <CoverRuleForm onDone={done} onCancel={closeModal} />)}>Set a rule</Btn>} />
        {book.coverRules.length ? (
          <Rows bare>
            {book.coverRules.map((c) => (
              <Row key={c.department_id} title={c.department_name} detail={COVER_MODE[c.cover_mode][1]} right={<span className="mono">{c.minimum_cover} · {COVER_MODE[c.cover_mode][0]}</span>} />
            ))}
          </Rows>
        ) : (
          <Note>Every department follows the company rule.</Note>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Adjust a balance" actions={<Btn size="sm" {...blockedBy(refused, book.types.filter((t) => !t.is_comp_off && t.accrual !== 'none').length === 0 && 'No kind of leave accrues, so there is no balance to adjust.')} onClick={() => open('Adjust a balance', <AdjustForm onDone={done} onCancel={closeModal} />)}>Adjust</Btn>} />
        <Note>Adds or takes away days from one person’s balance, with a reason that stays on record.</Note>
      </Card>
    </>
  )
}
