import { useState, type ReactNode } from 'react'
import { Field, Fields } from '@/shared/ui/Form'
import { Switch } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Card } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { RequireCap } from '@/shared/ui/RequireCap'
import { ServerScreen } from '@/shared/ui/ServerScreen'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { Fault } from '@/shared/ui/Fault'
import { Inline } from '@/shared/ui/Layout'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useDraft } from '@/shared/hooks/useDraft'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import { setTimeRule, useTimeRules, type TimeRules } from '@/domain/attendance/timeRules'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { shiftHours } from '@/domain/attendance/workingDay'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff } from '@/domain/people/roster'
import { SHIFTS } from '@/data/people'
import { durationText, parseDuration } from './rules'
import { lateSummary, overtimeSummary } from './lateAndOvertime'
import { Sites } from './tabs/Sites'
import { SetupPanel } from './server/SetupPanel'
import { useVariant } from '@/shared/lib/appearance'

function NumberField({ label, value, unit, hint, step, onChange, invalid }: { label: string; value: number; unit: string; hint: string; step: number; onChange: (v: number) => void; invalid: boolean }) {
  return (
    <Field label={label} hint={hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          type="number"
          min={0}
          step={step}
          value={value}
          className="w-24"
          {...(invalid ? { 'aria-invalid': true } : {})}
          onChange={(e) => {
            const n = parseFloat(e.target.value)
            if (n >= 0) onChange(n)
          }}
        />
        <span className="text-13">{unit}</span>
      </Inline>
    </Field>
  )
}

function DurationField({ label, value, unit, hint, onChange, invalid }: { label: string; value: number; unit: string; hint: string; onChange: (mins: number) => void; invalid: boolean }) {
  const [text, setText] = useState(durationText(value))
  const [held, setHeld] = useState(value)
  if (held !== value) {
    setHeld(value)
    setText(durationText(value))
  }
  const bad = parseDuration(text) === null
  return (
    <Field label={label} hint={bad ? <span className="text-warning-text">Type hours and minutes, like 9:00, or hours, like 7.5.</span> : hint}>
      <Inline gap={8}>
        <Input
          field
          mono
          inputMode="decimal"
          value={text}
          className="w-24"
          {...(bad || invalid ? { 'aria-invalid': true } : {})}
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
        <span className="text-13">{unit}</span>
      </Inline>
    </Field>
  )
}

function Produces({ rows }: { rows: [string, number, boolean?][] }) {
  return (
    <Card padded>
      <b className="text-13">What it produces now</b>
      {rows.map(([label, value, warn]) => (
        <DetailRow key={label} label={label} value={<b className={`font-mono tabular-nums ${warn ? 'text-warning-text' : ''}`}>{value}</b>} />
      ))}
    </Card>
  )
}

function Shifts() {
  const staff = useStaff()
  return (
    <SettingsSection title="Shifts" sub="All times in IST. Shifts are fixed on demo data.">
      <List>
        {SHIFTS.map((s) => {
          const on = staff.filter((p) => p.active !== false && (p.shift || 'day') === s.k).length
          return <ListItem key={s.k} title={s.n} detail={`${shiftHours(s)} · ${on} ${on === 1 ? 'person' : 'people'}`} right={<span className="text-13">{s.d}</span>} wrap />
        })}
      </List>
    </SettingsSection>
  )
}

function RuleEditor() {
  const { me } = useSession()
  const { toast } = useUi()
  const clock = useTimeclock()
  const rules = useTimeRules()
  const draft = useDraft<TimeRules>(rules, (k, v) => setTimeRule(me, k, v), { lateGraceMins: 'Late grace', otRate: 'Overtime is paid at', otAfterMins: 'Overtime starts after', otMonthlyCapMins: 'Most overtime in a month' })
  const [fault, refuse] = useRefusal()
  const time = draft.value
  const set = draft.set
  const late = lateSummary(clock.late)
  const ot = overtimeSummary(clock.overtime)
  const twoCols = (fields: ReactNode, aside: ReactNode) => <div className="grid items-start gap-4 min-[1081px]:grid-cols-[minmax(0,1fr)_18rem]">{fields}{aside}</div>

  return (
    <>
      <SettingsSection title="Late and overtime" sub="A change applies to everyone from the next punch. Records already made stay as they are.">
        {twoCols(
          <Card padded>
            <Fields>
              <NumberField label="Late grace" value={time.lateGraceMins} unit="minutes" step={5} hint="A punch inside the grace is not late." onChange={(v) => set('lateGraceMins', v)} invalid={draft.bad === 'lateGraceMins'} />
              <NumberField label="Overtime is paid at" value={time.otRate} unit="× the hourly rate" step={0.25} hint="From each person's own salary." onChange={(v) => set('otRate', v)} invalid={draft.bad === 'otRate'} />
              <DurationField label="Overtime starts after" value={time.otAfterMins} unit="hours in a day" hint="On the punches, less breaks." onChange={(v) => set('otAfterMins', v)} invalid={draft.bad === 'otAfterMins'} />
              <DurationField label="Most overtime in a month" value={time.otMonthlyCapMins} unit="hours" hint="Beyond it a claim is flagged, not refused." onChange={(v) => set('otMonthlyCapMins', v)} invalid={draft.bad === 'otMonthlyCapMins'} />
            </Fields>
          </Card>,
          <Produces
            rows={[
              ['Late marks, last 30 days', late.open],
              ['Late three times or more', late.repeat, !!late.repeat],
              ['Overtime claims this year', ot.claims],
              ['Waiting on a decision', ot.pending, !!ot.pending],
            ]}
          />,
        )}
        <Fault text={fault} />
        <Field
          layout="wrap"
          className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm"
          label={
            <span>
              <b>Overtime must be approved before it is paid</b>
              <span className="block text-13">{rules.otNeedsApproval ? 'Paid only once approved.' : <span className="text-warning-text">Off: every claim is paid as submitted.</span>}</span>
            </span>
          }
        >
          <Switch
            field
            checked={rules.otNeedsApproval}
            onChange={(on) => {
              if (refuse(setTimeRule(me, 'otNeedsApproval', on))) toast({ title: on ? 'Overtime now needs approval' : 'Overtime is paid as claimed', rec: 'Attendance rules' })
            }}
          />
        </Field>
      </SettingsSection>
      <DraftBar drafts={[draft]} onSaved={() => toast({ title: 'Attendance rules saved' })} />
    </>
  )
}

function SeedRules() {
  return (
    <>
      <Shifts />
      <RuleEditor />
      <Sites />
    </>
  )
}

export default function AttendanceRulesSection() {
  const reference = useVariant() === 'reference'
  const book = useAttendanceBook()
  return (
    <RequireCap cap="people">
      <ServerScreen title={reference ? 'Attendance rules and locations' : 'Attendance rules and sites'} needs={['attendance.punch']} connected={book.server} server={<SetupPanel />} seed={<SeedRules />} />
    </RequireCap>
  )
}
