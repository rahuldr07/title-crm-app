import { zoneLabel } from '@/shared/lib/ist'
import { Fault } from '@/shared/ui/Fault'
import { useState, type ReactNode } from 'react'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useConfirm } from '@/shared/ui/Confirm'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Switch } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Inline, Note } from '@/shared/ui/Layout'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { DraftBar } from '@/shared/ui/DraftBar'
import { useServerDraft } from '@/shared/hooks/useDraft'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useUi } from '@/shared/ui/UiProvider'
import { attendanceRefusal, useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { clockOk, minutesText } from '@/domain/attendance/attendance.map'
import { settingsBody, settingsProblem, shiftBody, shiftProblem, siteBody, siteProblem, type SettingsInput, type ShiftInput, type SiteInput } from '@/domain/attendance/setup.map'
import type { WireSettings, WireShift, WireSite } from '@/domain/attendance/attendance.api'
import { blockedBy } from '@/shared/lib/buttonProps'

function Form({ fault, children, onCancel, onSend, label }: { fault: string | null; children: React.ReactNode; onCancel: () => void; onSend: () => void; label: string }) {
  const busy = useAttendanceWritesPending()
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); onSend() }}>
      <Fault text={fault} />
      {children}
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit busy={busy}>
          {label}
        </Btn>
      </FormActions>
    </form>
  )
}

function SiteForm({ site, onDone, onCancel }: { site: WireSite | null; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState<SiteInput>({ name: site?.name ?? '', latitude: String(site?.latitude ?? ''), longitude: String(site?.longitude ?? ''), radius: String(site?.radius_metres ?? 250) })
  const [fault, setFault] = useState<string | null>(null)
  const set = (k: keyof SiteInput, x: string) => setV((p) => ({ ...p, [k]: x }))
  const send = async () => {
    const problem = siteProblem(v)
    if (problem) return setFault(problem)
    const body = siteBody(v)
    const out = site ? await writes.changeSite(site.id, body) : await writes.addSite(body)
    if (out.error) return setFault(out.error)
    onDone({ title: site ? 'Site updated' : 'Site added', rec: v.name.trim() })
  }
  return (
    <Form fault={fault} onCancel={onCancel} onSend={() => void send()} label="Save">
      <Fields>
        <Field label="Name" wide>
          <Input label="Name" value={v.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Latitude">
          <Input label="Latitude" value={v.latitude} onChange={(e) => set('latitude', e.target.value)} mono />
        </Field>
        <Field label="Longitude">
          <Input label="Longitude" value={v.longitude} onChange={(e) => set('longitude', e.target.value)} mono />
        </Field>
        <Field label="Radius in metres">
          <Input label="Radius in metres" value={v.radius} onChange={(e) => set('radius', e.target.value)} mono />
        </Field>
      </Fields>
    </Form>
  )
}

function ShiftForm({ shift, onDone, onCancel }: { shift: WireShift | null; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState<ShiftInput>({ code: shift?.code ?? '', name: shift?.name ?? '', starts: shift?.starts_at ?? '09:30', minutes: String(shift?.duration_minutes ?? 540) })
  const [fault, setFault] = useState<string | null>(null)
  const set = (k: keyof ShiftInput, x: string) => setV((p) => ({ ...p, [k]: x }))
  const send = async () => {
    const problem = shiftProblem(v, shift !== null)
    if (problem) return setFault(problem)
    const body = shiftBody(v)
    const out = shift ? await writes.changeShift(shift.id, { name: body.name, starts_at: body.starts_at, duration_minutes: body.duration_minutes }) : await writes.addShift(body)
    if (out.error) return setFault(out.error)
    onDone({ title: shift ? 'Shift updated' : 'Shift added', rec: v.name.trim() })
  }
  return (
    <Form fault={fault} onCancel={onCancel} onSend={() => void send()} label="Save">
      <Fields>
        {shift ? null : (
          <Field label="Code (lower case, no spaces)">
            <Input label="Code" value={v.code} onChange={(e) => set('code', e.target.value)} mono />
          </Field>
        )}
        <Field label="Name">
          <Input label="Name" value={v.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label={`Starts (${zoneLabel()}, 24 hour)`}>
          <Input label="Starts" value={v.starts} onChange={(e) => set('starts', e.target.value)} mono />
        </Field>
        <Field label="Length in minutes">
          <Input label="Length in minutes" value={v.minutes} onChange={(e) => set('minutes', e.target.value)} mono />
        </Field>
      </Fields>
      {clockOk(v.starts) ? null : <Note top={6}>Write the start as hours and minutes, like 09:30.</Note>}
    </Form>
  )
}

const MINUTES: [keyof SettingsInput, string, string, string][] = [
  ['grace', 'Late grace', 'minutes', 'After this a check-in is a late mark.'],
  ['otMin', 'Shortest overtime claim', 'minutes', 'A shorter stretch is not overtime.'],
  ['otCap', 'Most overtime in a month', 'minutes', 'Beyond it a claim is flagged.'],
  ['rate', 'Overtime is paid at', '% of the ordinary rate', '150 is one and a half times.'],
]

function Rules({ now, refused }: { now: WireSettings; refused: string | null }) {
  const writes = useAttendanceWrites()
  const { toast } = useUi()
  const saved: SettingsInput = { grace: String(now.late_grace_minutes), otMin: String(now.overtime_min_minutes), otCap: String(now.overtime_monthly_cap_minutes), approval: now.overtime_needs_approval, rate: String(now.overtime_rate_bps / 100) }
  const send = async (v: SettingsInput) => refused ?? settingsProblem(v) ?? (await writes.settings(settingsBody(v))).error
  const draft = useServerDraft(saved, send, () => toast({ title: 'Attendance rules saved', rec: 'Attendance rules' }))
  const [fault, refuse] = useRefusal()
  return (
    <SettingsSection title="Late and overtime" sub="A change applies to everyone from the next punch.">
      <Card padded>
        <Fields>
          {MINUTES.map(([k, label, unit, hint]) => (
            <Field key={k} label={label} hint={hint}>
              <Inline gap={8}>
                <Input field mono inputMode="decimal" className="w-24" value={String(draft.value[k])} disabled={!!refused} onChange={(e) => draft.set(k, e.target.value)} />
                <span className="text-13">{unit}</span>
              </Inline>
            </Field>
          ))}
        </Fields>
      </Card>
      <Fault text={fault} />
      <Field layout="wrap" className="flex items-center gap-3 rounded-ctl border border-border px-3.5 py-3 text-sm" label={<b>Overtime must be approved before it is paid</b>}>
        <Switch
          field
          checked={now.overtime_needs_approval}
          disabled={!!refused}
          onChange={(on) =>
            void send({ ...saved, approval: on }).then((no) => {
              if (refuse(no)) toast({ title: on ? 'Overtime now needs approval' : 'Overtime is paid as claimed', rec: 'Attendance rules' })
            })
          }
        />
      </Field>
      {refused ? <Note margin={0}>{refused}</Note> : null}
      <DraftBar drafts={[draft]} busy={draft.saving} />
    </SettingsSection>
  )
}

export function SetupPanel() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const refused = attendanceRefusal(book, 'Changing sites, shifts or rules', 'manage')
  const done = (m: ToastSpec) => {
    closeModal()
    toast(m)
  }
  const edit = (title: string, body: React.ReactNode) => openModal({ title, body })

  const confirmAway = (what: string, name: string, body: string, work: () => Promise<{ error: string | null }>, title: string) =>
    ask({
      intent: 'loss',
      title: `${what} ${name}?`,
      body,
      confirm: `${what} ${name}`,
      cancel: `Keep ${name}`,
      onConfirm: async () => {
        const o = await work()
        if (o.error) throw new Refusal(o.error)
        toast({ title, rec: name })
      },
    })

  const rowButtons = (onEdit: () => void, away: ReactNode) => (
    <span className="flex gap-2">
      <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={onEdit}>
        Edit
      </Btn>
      {away}
    </span>
  )

  return (
    <>
      <SettingsSection title="Shifts" sub={`All times in ${zoneLabel()}.`} actions={<Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => edit('Add a shift', <ShiftForm shift={null} onDone={done} onCancel={closeModal} />)}>Add a shift</Btn>}>
        {book.shifts.length ? (
          <List>
            {book.shifts.map((s) => (
              <ListItem
                key={s.id}
                title={s.name}
                detail={`${s.starts_at} to ${s.ends_at} ${zoneLabel()} · ${minutesText(s.duration_minutes)}${s.crosses_midnight ? ' · crosses midnight' : ''}`}
                right={rowButtons(
                  () => edit('Edit shift', <ShiftForm shift={s} onDone={done} onCancel={closeModal} />),
                  <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => confirmAway('Retire', s.name, 'A shift still on someone’s roster cannot be retired.', () => writes.retireShift(s.id), `${s.name} retired`)}>
                    Retire
                  </Btn>,
                )}
              />
            ))}
          </List>
        ) : (
          <Note margin={0}>No shift is defined, so nobody can be rostered yet.</Note>
        )}
      </SettingsSection>

      {book.settings ? <Rules now={book.settings} refused={refused} /> : (
        <SettingsSection title="Late and overtime">
          <Note margin={0}>The rules could not be read from the server. Reload to try again.</Note>
        </SettingsSection>
      )}

      <SettingsSection title="Sites" sub="A check-in outside every site is marked away, never refused." actions={<Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => edit('Add a site', <SiteForm site={null} onDone={done} onCancel={closeModal} />)}>Add a site</Btn>}>
        {book.sites.length ? (
          <List>
            {book.sites.map((s) => (
              <ListItem
                key={s.id}
                title={s.name}
                detail={`Within ${s.radius_metres} m of ${s.latitude}, ${s.longitude}`}
                right={rowButtons(
                  () => edit('Edit site', <SiteForm site={s} onDone={done} onCancel={closeModal} />),
                  <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => confirmAway('Remove', s.name, 'It is removed from the list of sites.', () => writes.removeSite(s.id), `${s.name} removed`)}>
                    Remove
                  </Btn>,
                )}
              />
            ))}
          </List>
        ) : (
          <Note margin={0}>No site is set, so every punch is flagged “no site” until you add one.</Note>
        )}
      </SettingsSection>
    </>
  )
}
