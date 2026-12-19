import { useStageName } from '@/domain/company/naming'
import { useWatch } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Radio, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { fileLeave, useLeave, useLeavePolicy, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { holidayOn, leaveUse, leaveUseText, restDay } from '@/domain/attendance/month'
import type { Leave, Swap } from '@/data/types'
import { useLeaveBalance } from '@/domain/leave/balance'
import { useSession } from '@/domain/auth/SessionProvider'
import { leaveCheck, type Note } from '@/domain/leave/leave'
import { whoName } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { fmtDate, fmtUsDate, iso, midnight, monthLabel, parseIso, parseUsDate, r2, toIst, TZ2, usDate } from '@/shared/lib/format'
import { payMonthNote } from '@/domain/payroll/payruns'
import { leaveSchema, leaveSpan } from './leaveSchema'
import { NOTE_TONE } from './noteTone'
import { hasQuota, noticeText } from './leaveText'
import { LeaveSummary } from './LeaveSummary'
import { OthersOnLeave } from './OthersOnLeave'
import { Banner } from '@/shared/ui/Banner'
import type { ToastSpec } from '@/shared/lib/toastSpec'

const LENGTHS = Array.from({ length: 30 }, (_, i) => i + 1)

const dayCount = (n: number) => `${n} day${n === 1 ? '' : 's'}`

const within = (d: Date, from: Date, to: Date) => iso(d) >= iso(from) && iso(d) <= iso(to)

function freeDay(personId: string, from: Date, leave: readonly Leave[], swaps: readonly Swap[]): Date {
  for (let i = 0; i < 60; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i)
    const taken = leave.some((l) => l.who === personId && (l.st === 'pending' || l.st === 'approved') && within(d, l.from, l.to))
    const swapped = swaps.some((x) => x.from === personId && x.st === 'pending' && x.d === usDate(d))
    if (!restDay(d) && !holidayOn(d) && !taken && !swapped) return d
  }
  return from
}

function NoteBanner({ note }: { note: Note }) {
  if (note.kind === 'plain') {
    return (
      <div className="tf-muted text-13 mb-2.5">
        {note.body}
      </div>
    )
  }
  return (
    <Banner tone={NOTE_TONE[note.kind]} className="mt-0 mb-2.5 mx-0">{note.title ? <b>{note.title}</b> : null}
        {note.title ? ' ' : null}
        {note.body}</Banner>
  )
}

export function LeaveForm({
  personId,
  startOn,
  cancelLabel = 'Cancel',
  sendLabel = 'Send for approval',
  onSent,
  onCancel,
}: {
  personId: string
  startOn?: string | undefined
  cancelLabel?: string
  sendLabel?: string
  onSent: (spec: ToastSpec) => void
  onCancel: () => void
}) {
  const { me } = useSession()
  const stageName = useStageName()
  const types = useLeaveTypes()
  const policy = useLeavePolicy()
  const balance = useLeaveBalance(personId)
  const leave = useLeave()
  const { swaps } = useTimeclock()
  const today = toIst(now())

  const first = startOn ? parseIso(startOn) : freeDay(personId, new Date(today.getFullYear(), today.getMonth(), today.getDate() + policy.noticeDays), leave, swaps)
  const form = useZodForm(leaveSchema(personId, stageName), {
    type: types[0]?.k ?? 'cl',
    days: '1',
    from: fmtDate(first),
    reason: '',
    cover: '',
  })
  const alert = useFormAlert()
  const [type, length, from] = useWatch({ control: form.control, name: ['type', 'days', 'from'] })
  const days = parseFloat(length)
  const { start, end } = leaveSpan(from, days)
  const used = Number.isFinite(days) ? leaveUse(start, end, days === 0.5) : 0
  const check = leaveCheck(personId, type, used, start, end)
  const quotaType = types.some((t) => t.k === type && hasQuota(t))
  const swapDays = swaps.filter((x) => x.from === personId && x.st === 'pending' && within(parseUsDate(x.d), start, end)).map((x) => fmtUsDate(x.d))

  const send = ({ reason, cover }: { reason: string; cover: string }) => {
    const refused = fileLeave(me, {
      who: personId,
      type,
      from: start,
      to: end,
      days: used,
      half: days === 0.5,
      reason,
      clash:
        check.short > 0 && check.cover
          ? {
              dep: check.cover.dep,
              left: check.cover.left,
              team: check.cover.team,
              who: check.clash.map((x) => whoName(x.who)),
              cover,
            }
          : null,
      shortNotice: check.notice < policy.noticeDays ? check.notice : null,
      overBalance: check.overBalance || null,
    })
    if (refused) return alert.fail(refused)
    onSent({
      title: 'Sent for approval',
      rec: `${types.find((t) => t.k === type)?.n ?? type}, ${fmtDate(start)}`,
      ...(check.short > 0 ? { text: 'The approver is told it leaves the department short.' } : {}),
    })
  }

  return (
    <Form form={form} onSubmit={send}>
      <Fields>
        <Field label="Type" as="group" id="lvT" wide>
          <div className="tf-choices" role="radiogroup" aria-labelledby="lvT">
            {types.map((t) => {
              const b = balance[t.k]
              return (
                <Radio
                  key={t.k}
                  field
                  name="leave-type"
                  card={{ title: t.n, detail: hasQuota(t) ? `${b?.left ?? 0} left` : undefined }}
                  checked={type === t.k}
                  onChange={() => form.setValue('type', t.k, { shouldDirty: true, shouldValidate: true })}
                />
              )
            })}
          </div>
        </Field>
        <Field label="How long" name="days">
          <Select
            field
            id="lvD"
            options={[
              ...(policy.halfDays ? [['0.5', 'Half day'] as const] : []),
              ...LENGTHS.map((x) => [String(x), `${x} day${x === 1 ? '' : 's'}`] as const),
            ]}
          />
        </Field>
      </Fields>

      <Fields>
        <Field label="Starting" name="from">
          <DatePicker field id="lvFrom" zone={TZ2} min={midnight(today)} />
        </Field>
        <Field label="Reason" name="reason" wide hint="Enough that whoever approves it does not have to ask.">
          <Textarea field id="lvR" rows={2} />
        </Field>
      </Fields>

      <OthersOnLeave personId={personId} start={start} end={end} />

      {swapDays.length ? (
        <NoteBanner note={{ kind: 'r', title: `Your shift swap on ${swapDays.join(', ')} is still waiting.`, body: 'Cancel it on My time if you take leave that day.' }} />
      ) : null}
      {check.notes.filter((n) => n.kind !== 'v').map((n, i) => (
        <NoteBanner key={`${n.kind}-${i}`} note={n} />
      ))}
      {check.notice < 0 ? (
        <NoteBanner
          note={{ kind: 'r', title: `${noticeText(check.notice)}.`, body: 'Allowed for a day already missed. Once approved it counts in that month’s attendance and payslip, unless payroll has already locked or approved that month.' }}
        />
      ) : null}

      {check.overBalance > 0 ? (
        <NoteBanner note={{ kind: 'plain', body: `${payMonthNote(end) ?? `The unpaid days come off the ${monthLabel(end)} payslip`}.` }} />
      ) : null}

      {check.needReason ? (
        <Field
          label="How will the department manage?"
          hint="Asked because this leaves the department below the agreed cover. It goes to the approver with the request."
          name="cover"
        >
          <Input field id="lvC" placeholder="Who is covering, or why it can wait" />
        </Field>
      ) : null}

      <FormAlert alert={alert} margin="10px 0 0" />

      <FormActions>
        <LeaveSummary
          days={Number.isFinite(days) ? leaveUseText(start, end, used) : 'Pick how long'}
          left={quotaType && Number.isFinite(days) ? `${r2(Math.max(0, (balance[type]?.left ?? 0) - used))} ${types.find((t) => t.k === type)?.n.toLowerCase() ?? 'days'}` : null}
          unpaid={dayCount(r2(check.overBalance))}
          bad={check.overBalance > 0}
        />
        <Btn variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Btn>
        <Btn submit disabled={check.blocked} why="Department cover rules block these dates. Pick other days.">
          {sendLabel}
        </Btn>
      </FormActions>
    </Form>
  )
}
