import { useStageName } from '@/domain/company/naming'
import { useWatch } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Radio, Select, Textarea } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { fileLeave, useLeavePolicy, useLeaveTypes } from '@/domain/leave/leaveStore'
import { useLeaveBalance } from '@/domain/leave/balance'
import { useSession } from '@/domain/auth/SessionProvider'
import { leaveCheck, type Note } from '@/domain/leave/leave'
import { whoName } from '@/domain/people/roster'
import { now } from '@/shared/lib/clock'
import { fmtDate, midnight, monthLabel, parseIso, r2, toIst, TZ2 } from '@/shared/lib/format'
import { payMonthNote } from '@/domain/payroll/payruns'
import { leaveSchema, leaveSpan } from './leaveSchema'
import { NOTE_TONE } from './noteTone'
import { hasQuota, noticeText } from './leaveText'
import { LeaveSummary } from './LeaveSummary'
import { Banner } from '@/shared/ui/Banner'
import type { ToastSpec } from '@/shared/lib/toastSpec'

const LENGTHS = Array.from({ length: 30 }, (_, i) => i + 1)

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
  const today = toIst(now())

  const first = startOn ? parseIso(startOn) : new Date(today.getFullYear(), today.getMonth(), today.getDate() + policy.noticeDays)
  const form = useZodForm(leaveSchema(personId, stageName), {
    type: types[0]?.k ?? 'pl',
    days: '1',
    from: fmtDate(first),
    reason: '',
    cover: '',
  })
  const alert = useFormAlert()
  const [type, length, from] = useWatch({ control: form.control, name: ['type', 'days', 'from'] })
  const days = parseFloat(length)
  const { start, end } = leaveSpan(from, days)
  const check = leaveCheck(personId, type, days, start, end)
  const quotaType = types.some((t) => t.k === type && hasQuota(t))

  const send = ({ reason, cover }: { reason: string; cover: string }) => {
    const refused = fileLeave(me, {
      who: personId,
      type,
      from: start,
      to: end,
      days,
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

      {check.notes.map((n, i) => (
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

      <LeaveSummary
        days={Number.isFinite(days) ? r2(days) : '—'}
        left={quotaType && Number.isFinite(days) ? r2(Math.max(0, (balance[type]?.left ?? 0) - days)) : '—'}
        unpaid={Number.isFinite(days) ? r2(check.overBalance) : '—'}
        bad={check.overBalance > 0}
      />

      <FormAlert alert={alert} margin="10px 0 0" />

      <FormActions>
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
