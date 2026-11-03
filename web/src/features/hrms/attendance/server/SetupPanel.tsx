import { zoneLabel } from '@/shared/lib/ist'
import { useState } from 'react'
import { Fault } from '@/shared/ui/Fault'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useConfirm } from '@/shared/ui/Confirm'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Checkbox, Input } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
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

function SettingsForm({ now, onDone, onCancel }: { now: WireSettings; onDone: (m: ToastSpec) => void; onCancel: () => void }) {
  const writes = useAttendanceWrites()
  const [v, setV] = useState<SettingsInput>({
    grace: String(now.late_grace_minutes),
    otMin: String(now.overtime_min_minutes),
    otCap: String(now.overtime_monthly_cap_minutes),
    approval: now.overtime_needs_approval,
    rate: String(now.overtime_rate_bps / 100),
  })
  const [fault, setFault] = useState<string | null>(null)
  const send = async () => {
    const problem = settingsProblem(v)
    if (problem) return setFault(problem)
    const out = await writes.settings(settingsBody(v))
    if (out.error) return setFault(out.error)
    onDone({ title: 'Attendance rules saved', rec: 'Attendance rules' })
  }
  return (
    <Form fault={fault} onCancel={onCancel} onSend={() => void send()} label="Save">
      <Fields>
        <Field label="Grace before a punch is late (minutes)">
          <Input label="Grace" value={v.grace} onChange={(e) => setV((p) => ({ ...p, grace: e.target.value }))} mono />
        </Field>
        <Field label="Shortest overtime claim (minutes)">
          <Input label="Shortest overtime claim" value={v.otMin} onChange={(e) => setV((p) => ({ ...p, otMin: e.target.value }))} mono />
        </Field>
        <Field label="Overtime cap per month (minutes)">
          <Input label="Overtime cap" value={v.otCap} onChange={(e) => setV((p) => ({ ...p, otCap: e.target.value }))} mono />
        </Field>
        <Field label="Overtime pays (percent of the ordinary rate)">
          <Input label="Overtime rate" value={v.rate} onChange={(e) => setV((p) => ({ ...p, rate: e.target.value }))} mono />
        </Field>
        <Field label="Approval" wide>
          <Checkbox label="Overtime needs approval" checked={v.approval} onChange={(e) => setV((p) => ({ ...p, approval: e.target.checked }))} />
        </Field>
      </Fields>
    </Form>
  )
}

export function SetupPanel() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  const refused = attendanceRefusal(book, 'Changing sites, shifts or rules', 'manage')
  const done = (m: ToastSpec) => {
    closeModal()
    toast(m)
  }
  const edit = (title: string, body: React.ReactNode) => openModal({ title, body })
  const mono = (v: React.ReactNode) => <span className="font-mono tabular-nums">{v}</span>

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
        refuse(null)
        toast({ title, rec: name })
      },
    })

  return (
    <>
      <Fault text={fault} />
      <Card>
        <CardHead title="Office sites" actions={<Btn size="sm" {...blockedBy(refused)} onClick={() => edit('Add a site', <SiteForm site={null} onDone={done} onCancel={closeModal} />)}>＋ Add site</Btn>} />
        {book.sites.length ? (
          <List bare>
            {book.sites.map((s) => (
              <ListItem
                key={s.id}
                title={s.name}
                detail={`${s.latitude}, ${s.longitude} · ${s.radius_metres} m`}
                right={
                  <span className="flex gap-2">
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => edit('Edit site', <SiteForm site={s} onDone={done} onCancel={closeModal} />)}>
                      Edit
                    </Btn>
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => confirmAway('Remove', s.name, 'Punches near it are flagged as away from site from now on. Punches already recorded keep their place.', () => writes.removeSite(s.id), `${s.name} removed`)}>
                      Remove
                    </Btn>
                  </span>
                }
              />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>No site is set, so every punch is flagged “no site” until you add one.</Note>
          </CardBody>
        )}
      </Card>

      <Card top={16}>
        <CardHead title="Shifts" actions={<Btn size="sm" {...blockedBy(refused)} onClick={() => edit('Add a shift', <ShiftForm shift={null} onDone={done} onCancel={closeModal} />)}>＋ Add shift</Btn>} />
        {book.shifts.length ? (
          <List bare>
            {book.shifts.map((s) => (
              <ListItem
                key={s.id}
                title={s.name}
                detail={`${s.starts_at} to ${s.ends_at} ${zoneLabel()} · ${minutesText(s.duration_minutes)}${s.crosses_midnight ? ' · crosses midnight' : ''}`}
                right={
                  <span className="flex gap-2">
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} onClick={() => edit('Edit shift', <ShiftForm shift={s} onDone={done} onCancel={closeModal} />)}>
                      Edit
                    </Btn>
                    <Btn size="sm" variant="outline" {...blockedBy(refused)} busy={busy} onClick={() => confirmAway('Retire', s.name, 'Nobody can be rostered on it after this. Days already rostered keep it.', () => writes.retireShift(s.id), `${s.name} retired`)}>
                      Retire
                    </Btn>
                  </span>
                }
              />
            ))}
          </List>
        ) : (
          <CardBody>
            <Note>No shift is defined, so nobody can be rostered yet.</Note>
          </CardBody>
        )}
      </Card>

      <Card top={16}>
        <CardHead
          title="Rules"
          actions={
            <Btn size="sm" {...blockedBy(refused, !book.settings && 'The attendance rules have not loaded yet.')} onClick={() => book.settings && edit('Attendance rules', <SettingsForm now={book.settings} onDone={done} onCancel={closeModal} />)}>
              Change
            </Btn>
          }
        />
        {book.settings ? (
          <List bare>
            <ListItem title="Grace before a punch counts as late" right={mono(`${book.settings.late_grace_minutes} min`)} />
            <ListItem title="Shortest overtime claim" right={mono(`${book.settings.overtime_min_minutes} min`)} />
            <ListItem title="Overtime cap per month" right={mono(minutesText(book.settings.overtime_monthly_cap_minutes))} />
            <ListItem title="Overtime needs approval" right={mono(book.settings.overtime_needs_approval ? 'yes' : 'no')} />
            <ListItem title="Overtime pays" right={mono(`${book.settings.overtime_rate_bps / 100}% of the ordinary rate`)} />
          </List>
        ) : (
          <CardBody>
            <Note>The rules could not be read from the server.</Note>
          </CardBody>
        )}
      </Card>
    </>
  )
}
