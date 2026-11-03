import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Refusal } from '@/shared/lib/refusal'
import type { CSSProperties } from 'react'
import { Btn } from '@/shared/ui/Button'
import { RowActions } from '@/shared/ui/RowActions'
import { Field, Fields } from '@/shared/ui/Form'
import { Checkbox, Radio } from '@/shared/ui/Controls'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { SectionHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useTimeclock } from '@/domain/attendance/TimeclockProvider'
import {
  removeLeaveType,
  saveLeaveType,
  setLeavePolicy,
  typeInUse,
  useLeave,
  useLeavePolicy,
  useLeaveTypes,
} from '@/domain/leave/leaveStore'
import { setTimeRule, useTimeRules, type TimeRules } from '@/domain/attendance/timeRules'
import { useSession } from '@/domain/auth/SessionProvider'
import { CLASHRULES } from '@/domain/leave/leave'
import type { LeavePolicy as Policy, LeaveType } from '@/data/types'
import { r2 } from '@/shared/lib/format'
import { NumberField, Outcome } from './PolicyFields'
import { TypeForm } from './forms/TypeForm'
import { lateSummary, overtimeSummary } from './lateAndOvertime'
import { DataTable } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'

const TWO = 'grid items-start gap-5 min-[1081px]:grid-cols-2'

const OPTION: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  fontSize: 'var(--text-sm)',
  padding: '11px 13px',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius-md)',
  marginTop: 12,
}

export function LeavePolicy() {
  const { toast, openModal, closeModal } = useUi()
  const ask = useConfirm()
  const { me } = useSession()
  const clock = useTimeclock()
  const policy = useLeavePolicy()
  const types = useLeaveTypes()
  const time = useTimeRules()
  const requests = useLeave()

  const [fault, refuse] = useRefusal()

  const setPolicy = <K extends keyof Policy>(k: K, v: Policy[K]) => {
    refuse(setLeavePolicy(me, k, v))
  }

  const setTime = <K extends keyof TimeRules>(k: K, v: TimeRules[K]) => {
    refuse(setTimeRule(me, k, v))
  }

  const editType = (existing?: LeaveType) =>
    openModal({
      title: existing ? `Edit ${existing.n}` : 'Add a leave type',
      body: (
        <TypeForm
          id="lt-form"
          initial={existing ?? { k: '', n: '', annual: 0, carry: 0, enc: false, c: 'n', d: '' }}
          onSubmit={(held) => {
            const refused = saveLeaveType(me, held, existing?.k)
            if (refused) return refused
            closeModal()
            toast({ title: existing ? 'Leave type saved' : 'Leave type added', rec: held.n })
            return null
          }}
        />
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Cancel
          </Btn>
          <Btn submit form="lt-form">
            {existing ? 'Save type' : 'Add type'}
          </Btn>
        </>
      ),
    })

  const removeType = (t: LeaveType) =>
    ask({
      intent: 'loss',
      title: `Remove ${t.n}?`,
      body: 'People can no longer apply for it. Leave already taken stays on record.',
      confirm: `Remove ${t.n}`,
      cancel: `Keep ${t.n}`,
      onConfirm: () => {
        const refused = removeLeaveType(me, t.k)
        if (refused) throw new Refusal(refused)
        toast({ title: 'Leave type removed', rec: t.n })
      },
    })

  const late = lateSummary(clock.late)
  const ot = overtimeSummary(clock.overtime)

  return (
    <>
      <Fault text={fault} />
      <Card>
        <CardHead
          title="Leave types"
          actions={
            <Btn size="sm" onClick={() => editType()}>
              ＋ Add a type
            </Btn>
          }
        />
        <DataTable
          frame={false}
          noun="leave types"
          min={900}
          cols={[
            { l: 'Type', w: 190, f: 0 },
            { l: 'Days a year', w: 110, f: 0 },
            { l: 'Carries over', w: 110, f: 0, sort: false },
            { l: 'Encashable', w: 120, f: 0 },
            { l: 'How it behaves' },
            { l: '', w: 64, f: 0, sort: false },
          ]}
          rows={types.map((t) => ({
            id: t.k,
            c: [
              { v: t.n, chip: t.c },
              { v: t.annual || '—', mono: true, s: t.annual ? `${r2(t.annual / 12)} a month` : 'earned', sort: t.annual },
              { v: t.carry || 'none', mono: true, tone: t.carry ? undefined : 'gr', sort: t.carry },
              { raw: t.enc ? <Chip kind="v">Yes</Chip> : <span className="tf-muted">No</span>, sort: t.enc ? 1 : 0 },
              { v: t.d, tone: 'gr', small: true },
              {
                raw: (
                  <RowActions
                    name={t.n}
                    actions={[
                      { label: 'Edit', onSelect: () => editType(t) },
                      { label: 'Remove', danger: true, refused: typeInUse(requests, t.k), onSelect: () => removeType(t) },
                    ]}
                  />
                ),
              },
            ],
          }))}
          emptyText="No leave types yet, so nobody can apply for leave. Add the first one with ＋ Add a type."
        />
      </Card>
      <Note top={10}>
        Changing a quota changes everyone’s balance from now, because a balance is earned minus taken
        rather than a stored number. A type somebody has already used cannot be removed — the history
        would stop making sense.
      </Note>

      <div className={`${TWO} mt-4.5`}>
        <Card padded>
          <Label>When somebody applies</Label>
          <Fields>
            <NumberField
              id="lp-noticeDays"
              label="Notice normally expected"
              value={policy.noticeDays}
              suffix="days ahead"
              hint="A request inside this is allowed, but flagged to the approver so it is a decision rather than a surprise."
              onChange={(v) => setPolicy('noticeDays', v)}
            />
            <NumberField
              id="lp-maxConsecutive"
              label="Longest single request"
              value={policy.maxConsecutive}
              suffix="days"
              hint="Beyond this the form says it needs a conversation, not just an approval."
              onChange={(v) => setPolicy('maxConsecutive', v)}
            />
          </Fields>
          <Field
            layout="wrap"
            style={OPTION}
            label={
              <span>
                <b>Allow half days</b>
                <div className="tf-muted text-13">Without them people take a whole day they did not need.</div>
              </span>
            }
          >
            <Checkbox field checked={policy.halfDays} onChange={(e) => setPolicy('halfDays', e.target.checked)} />
          </Field>
        </Card>

        <Card padded>
          <Label>When it would leave a department short</Label>
          <NumberField
            id="lp-minCover"
            label="People who must stay working"
            value={policy.minCover}
            suffix="at least"
            hint="Counted across the department for every day of the request."
            onChange={(v) => setPolicy('minCover', v)}
          />
          <div className="grid gap-2 mt-3">
            {Object.entries(CLASHRULES).map(([k, v]) => {
              const on = policy.clashRule === k
              return (
                <Field
                  key={k}
                  layout="wrap"
                  label={
                    <span>
                      <b>{v[0]}</b>
                      <div className="tf-muted text-13">{v[1]}</div>
                    </span>
                  }
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    fontSize: 'var(--text-sm)',
                    padding: '11px 13px',
                    border: `1px solid ${on ? 'var(--primary)' : 'var(--border)'}`,
                    borderRadius: 'var(--radius-md)',
                    background: on ? 'var(--tone-brand-soft)' : 'var(--card)',
                  }}
                >
                  <Radio
                    field
                    name="clashrule"
                    checked={on}
                    onChange={() => setPolicy('clashRule', k)}
                    style={{ marginTop: 2 }}
                  />
                </Field>
              )
            })}
          </div>
          <Note top={12}>
            Blocking outright is the strictest and the most likely to be worked around — somebody will
            simply not record the day. “Ask for a reason” keeps the record honest and still puts the
            decision in front of the approver.
          </Note>
        </Card>
      </div>

      <SectionHead>Late logins</SectionHead>
      <div className={TWO}>
        <Card padded>
          <Label>When a punch counts as late</Label>
          <Fields>
            <NumberField
              id="late-grace"
              label="Grace after the shift start"
              value={time.lateGraceMins}
              suffix="minutes"
              step={5}
              hint="A punch inside the grace period is not recorded as late at all. Zero is allowed, and it is a harsher rule than most people expect — a commute is not a decision."
              onChange={(v) => setTime('lateGraceMins', v)}
            />
          </Fields>
        </Card>
        <Card padded>
          <Label>What that rule produces right now</Label>
          <Outcome label="Late marks in the last 30 days" value={late.open} />
          <Outcome label="People affected" value={late.people} />
          <Outcome label="Repeatedly late" value={late.repeat} warn={!!late.repeat} />
          <Outcome label="Waived" value={late.waived} />
          <Note top={12}>
            Widening the grace period does not erase anything already recorded — it changes what gets
            recorded from here. The log is under <b>Attendance → Late logins</b>.
          </Note>
        </Card>
      </div>

      <SectionHead>Overtime</SectionHead>
      <div className={TWO}>
        <Card padded>
          <Label>How it is paid</Label>
          <Fields>
            <NumberField
              id="ot-rate"
              label="Rate"
              value={time.otRate}
              suffix="× the ordinary hourly rate"
              step={0.25}
              hint="Worked out from each person's own salary, so it follows a raise without anyone updating a table."
              onChange={(v) => setTime('otRate', v)}
            />
            <NumberField
              id="ot-after"
              label="Counts as overtime after"
              value={time.otAfterMins}
              suffix={`minutes in a day — ${r2(time.otAfterMins / 60)} hours`}
              step={30}
              hint="Measured on the punches, after breaks are taken off."
              onChange={(v) => setTime('otAfterMins', v)}
            />
            <NumberField
              id="ot-cap"
              label="Most in a month"
              value={time.otMonthlyCapMins}
              suffix={`minutes — ${r2(time.otMonthlyCapMins / 60)} hours`}
              step={60}
              hint="A cap protects the person as much as the budget. Beyond it the claim is flagged rather than refused, because the work was still done."
              onChange={(v) => setTime('otMonthlyCapMins', v)}
            />
          </Fields>
          <Field
            layout="wrap"
            style={OPTION}
            label={
              <span>
                <b>Overtime must be approved before it is paid</b>
                <div className="tf-muted text-13">
                  {time.otNeedsApproval ? (
                    'A claim waits for a decision and reaches the payslip only once approved.'
                  ) : (
                    <span className="text-warning-strong">
                      Off — every claim is paid as submitted. That is a lot of trust to put in a form.
                    </span>
                  )}
                </div>
              </span>
            }
          >
            <Checkbox
              field
              checked={time.otNeedsApproval}
              onChange={(e) => setTime('otNeedsApproval', e.target.checked)}
            />
          </Field>
        </Card>
        <Card padded>
          <Label>What the rules produce right now</Label>
          <Outcome label="Claims this year" value={ot.claims} />
          <Outcome label="Awaiting a decision" value={ot.pending} warn={!!ot.pending} />
          <Outcome label="Approved so far" value={ot.approved} />
          <Note top={12}>
            Changing the rate above moves what overtime costs for everyone at once. It is worth seeing
            before you save it.
          </Note>
        </Card>
      </div>
    </>
  )
}
