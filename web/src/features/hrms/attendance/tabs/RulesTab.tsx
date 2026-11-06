import { useState, type ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Field } from '@/shared/ui/Form'
import { Checkbox, Input } from '@/shared/ui/Controls'
import { Card, Label } from '@/shared/ui/Card'
import { LinkButton } from '@/shared/ui/Button'
import { DetailRow } from '@/shared/ui/DetailList'
import { useUi } from '@/shared/ui/UiProvider'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { setTimeRule, useTimeRules, type TimeRules } from '@/domain/attendance/timeRules'
import { useSession } from '@/domain/auth/SessionProvider'
import { Inline, Note } from '@/shared/ui/Layout'
import { useDraft } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'
import { durationText, parseDuration } from '@/features/hrms/attendance/rules'
import { lateSummary, overtimeSummary } from '@/features/hrms/attendance/lateAndOvertime'
import { Sites } from './Sites'

function NumberField({ id, label, value, suffix, hint, step, onChange }: { id: string; label: string; value: number; suffix: string; hint: string; step: number; onChange: (v: number) => void }) {
  return (
    <Field label={label} id={id} hint={hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          type="number"
          min={0}
          step={step}
          value={value}
          className="w-24"
          onChange={(e) => {
            const n = parseFloat(e.target.value)
            if (n >= 0) onChange(n)
          }}
        />
        <span className="text-13">{suffix}</span>
      </Inline>
    </Field>
  )
}

function DurationField({ id, label, value, suffix, hint, onChange }: { id: string; label: string; value: number; suffix: string; hint: string; onChange: (mins: number) => void }) {
  const [text, setText] = useState(durationText(value))
  const [held, setHeld] = useState(value)
  if (held !== value) {
    setHeld(value)
    setText(durationText(value))
  }
  const bad = parseDuration(text) === null
  return (
    <Field label={label} id={id} hint={bad ? <span className="text-warning-strong">Type hours and minutes, like 9:00, or hours, like 7.5.</span> : hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          inputMode="decimal"
          value={text}
          className="w-24"
          {...(bad ? { 'aria-invalid': true } : {})}
          onChange={(e) => {
            setText(e.target.value)
            const m = parseDuration(e.target.value)
            if (m !== null) {
              setHeld(m)
              onChange(m)
            }
          }}
          onBlur={() => setText(durationText(value))}
        />
        <span className="text-13">{suffix}</span>
      </Inline>
    </Field>
  )
}

function Group({ title, aside, children }: { title: string; aside: ReactNode; children: ReactNode }) {
  return (
    <Card padded top={16}>
      <div className="grid items-start gap-6 min-[1081px]:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid gap-4">
          <Label>{title}</Label>
          {children}
        </div>
        <aside className="grid gap-1 rounded-lg bg-muted p-4">{aside}</aside>
      </div>
    </Card>
  )
}

const Outcome = ({ label, value, warn }: { label: string; value: number; warn?: boolean }) => (
  <DetailRow label={label} value={<b className={`font-mono tabular-nums ${warn ? 'text-warning-strong' : ''}`}>{value}</b>} />
)

export function RulesTab() {
  const { can } = useSession()
  return (
    <>
      {can('people') ? <RuleEditor /> : <RuleSummary />}
      <Sites />
    </>
  )
}

function RuleSummary() {
  const time = useTimeRules()
  return (
    <Card padded>
      <Label>Late logins and overtime</Label>
      <Note size="body" margin={0}>
        A punch more than {time.lateGraceMins} minutes after the shift start is late. Overtime counts after {durationText(time.otAfterMins)} hours in a day,
        at {time.otRate}× the ordinary hourly rate and at most {durationText(time.otMonthlyCapMins)} hours a month
        {time.otNeedsApproval ? ', and is paid only once approved' : ', and is paid as claimed'}. A company admin changes these rules.
      </Note>
    </Card>
  )
}

function RuleEditor() {
  const { me } = useSession()
  const { toast } = useUi()
  const go = useGo()
  const clock = useTimeclock()
  const draft = useDraft<TimeRules>(useTimeRules(), (k, v) => setTimeRule(me, k, v))
  const time = draft.value
  const set = draft.set
  const late = lateSummary(clock.late)
  const ot = overtimeSummary(clock.overtime)

  return (
    <>
      <Group
        title="When a punch counts as late"
        aside={
          <>
            <b className="text-13">What it produces now</b>
            <Outcome label="Late marks, last 30 days" value={late.open} />
            <Outcome label="People affected" value={late.people} />
            <Outcome label="Late three times or more" value={late.repeat} warn={!!late.repeat} />
            <Outcome label="Waived" value={late.waived} />
            <Note top={8}>
              A wider grace changes only future records. The log is under{' '}
              <LinkButton onClick={() => go({ to: '/attend', search: { tab: 'Late logins' } })}>Late logins</LinkButton>.
            </Note>
          </>
        }
      >
        <NumberField
          id="late-grace"
          label="Grace after the shift start"
          value={time.lateGraceMins}
          suffix="minutes"
          step={5}
          hint="A punch inside the grace is not recorded as late at all. Zero is allowed, and it is harsher than most people expect: a commute is not a decision."
          onChange={(v) => set('lateGraceMins', v)}
        />
      </Group>

      <Group
        title="Overtime"
        aside={
          <>
            <b className="text-13">What it produces now</b>
            <Outcome label="Claims this year" value={ot.claims} />
            <Outcome label="Waiting on a decision" value={ot.pending} warn={!!ot.pending} />
            <Outcome label="Approved so far" value={ot.approved} />
            <Note top={8}>Changing the rate moves overtime cost for everyone at once.</Note>
          </>
        }
      >
        <NumberField
          id="ot-rate"
          label="Rate"
          value={time.otRate}
          suffix="× the ordinary hourly rate"
          step={0.25}
          hint="Worked out from each person's own salary, so it follows a raise without anyone updating a table."
          onChange={(v) => set('otRate', v)}
        />
        <DurationField
          id="ot-after"
          label="Counts as overtime after"
          value={time.otAfterMins}
          suffix="hours in a day"
          hint="Measured on the punches, after breaks are taken off."
          onChange={(v) => set('otAfterMins', v)}
        />
        <DurationField
          id="ot-cap"
          label="Most in a month"
          value={time.otMonthlyCapMins}
          suffix="hours"
          hint="Beyond it a claim is flagged rather than refused, because the work was still done."
          onChange={(v) => set('otMonthlyCapMins', v)}
        />
        <Field
          layout="wrap"
          className="flex items-start gap-2.5 rounded-md border border-border p-3"
          label={
            <span>
              <b>Overtime must be approved before it is paid</b>
              <span className="block text-13">
                {time.otNeedsApproval ? (
                  'A claim waits for a decision and reaches the payslip only once approved.'
                ) : (
                  <span className="text-warning-strong">Off: every claim is paid as submitted.</span>
                )}
              </span>
            </span>
          }
        >
          <Checkbox field checked={time.otNeedsApproval} onChange={(e) => set('otNeedsApproval', e.target.checked)} />
        </Field>
      </Group>
      <DraftBar drafts={[draft]} onSaved={() => toast({ title: 'Attendance rules saved' })} />
    </>
  )
}
