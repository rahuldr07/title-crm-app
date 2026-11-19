import { useController } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Label } from '@/shared/ui/Card'
import { Banner } from '@/shared/ui/Banner'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { fmtDate, fmtUsDate, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { useStageName } from '@/domain/company/naming'
import { useStaff, findPerson } from '@/domain/people/roster'
import { departmentIds, useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { staffRefusal, useStaffBook } from '@/domain/people/staffBook'
import { departmentsToSend, serverStaffSchema, staffBodyFrom } from './serverStaffSchema'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export function ServerStaffForm({ id, onCancel, onDone }: { id?: string | undefined; onCancel: () => void; onDone: (spec: ToastSpec) => void }) {
  const staff = useStaff()
  const book = useStaffBook()
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const stageName = useStageName()
  const rec = findPerson(staff, id)
  const alert = useFormAlert()

  const form = useZodForm(serverStaffSchema, {
    name: rec?.n ?? '',
    mail: rec?.e ?? '',
    code: rec?.srv?.code ?? '',
    mob: rec?.mob ?? '',
    personal: rec?.srv?.personalEmail ?? '',
    addr: rec?.addr ?? '',
    emgN: rec?.emg.n ?? '',
    emgRel: rec?.emg.rel ?? '',
    emgMob: rec?.emg.mob ?? '',
    doj: rec?.doj ? fmtUsDate(rec.doj) : '',
    dob: rec?.dob ? fmtUsDate(rec.dob) : '',
    cap: String(rec?.cap ?? 10),
    dep: rec?.dep ?? [],
  })
  const { field: dep } = useController({ control: form.control, name: 'dep' })
  const refused = staffRefusal('manageStaff', id ? 'Saving this record' : 'Adding staff')
  const readable = book.caps.viewDepartments && !book.unread.includes('departments')
  const live = book.wireDepartments.filter((d) => d.pipeline_position !== null || !d.is_builtin)

  return (
    <Form
      form={form}
      onSubmit={(v) => {
        if (refused) return alert.fail(refused)
        const body = staffBodyFrom(v, departmentsToSend(readable, rec?.dep ?? [], v.dep, departmentIds))
        void (id ? writes.change(id, body) : writes.add(body)).then(({ error }) => {
          if (error) return alert.fail(error)
          onDone({ title: id ? 'Staff saved' : 'Staff added', rec: v.name })
        })
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      {refused ? (
        <Banner tone="info" margin="0 0 14px">
          {refused}
        </Banner>
      ) : null}

      <Fields>
        <Field label="Full name" name="name">
          <Input field id="s-n" placeholder="e.g. Meera Nair" autoComplete="off" />
        </Field>
        <Field label="Work email" name="mail" hint="Needed to invite them to sign in.">
          <Input field id="s-e" type="email" placeholder="name@company.com" autoComplete="off" />
        </Field>
        <Field label="Employee code" name="code">
          <Input field mono id="s-code" autoComplete="off" />
        </Field>
        <Field label="Daily target" name="cap" hint="How many stage tasks they can hold. Assignment never fills anyone past this.">
          <Input field mono id="s-c" type="number" min={0} max={200} />
        </Field>
        <Field label="Date of joining" name="doj" hint="Drives the first month’s pro-rata, leave accrual and gratuity.">
          <DatePicker field id="s-doj" zone={TZ2} placeholder={fmtDate(now())} />
        </Field>
        <Field label="Date of birth" name="dob">
          <DatePicker field id="s-dob" zone={TZ2} placeholder={fmtDate(now())} />
        </Field>
      </Fields>

      {readable ? (
        <>
      <div className="mt-4.5">
        <Label>Departments</Label>
      </div>
      <div className="grid gap-2">
        {live.map((d) => (
          <Field
            key={d.id}
            layout="wrap"
            style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 'var(--text-sm)', padding: '8px 11px', border: '1px solid var(--border)', borderRadius: 'var(--radius-ctl)', background: 'var(--surface2)' }}
            label={<> {stageName(d.name)}</>}
          >
            <Checkbox
              field
              checked={dep.value.includes(d.name)}
              onChange={(e) => dep.onChange(e.target.checked ? [...dep.value, d.name] : dep.value.filter((y) => y !== d.name))}
            />
          </Field>
        ))}
      </div>
        </>
      ) : (
        <Banner tone="info" margin="14px 0 0">
          Departments are not shown because this account cannot read them. Saving leaves this person’s departments as they are.
        </Banner>
      )}

      <div className="mt-4.5">
        <Label>Contact</Label>
      </div>
      <Fields>
        <Field label="Mobile" name="mob" hint="With the country code, like +919876543210.">
          <Input field mono id="s-mob" placeholder="+919876543210" autoComplete="off" />
        </Field>
        <Field label="Personal email" name="personal">
          <Input field id="s-pe" type="email" autoComplete="off" />
        </Field>
        <Field label="Address" wide name="addr">
          <Input field id="s-addr" placeholder="Street, area, city, PIN" autoComplete="off" />
        </Field>
      </Fields>

      <div className="mt-4.5">
        <Label>In an emergency</Label>
      </div>
      <Fields>
        <Field label="Who to call" name="emgN">
          <Input field id="s-en" autoComplete="off" />
        </Field>
        <Field label="Relationship" name="emgRel">
          <Input field id="s-er" autoComplete="off" />
        </Field>
        <Field label="Their number" name="emgMob">
          <Input field mono id="s-em" placeholder="+919876543210" autoComplete="off" />
        </Field>
      </Fields>

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn submit {...blockedBy(refused)} busy={pending}>
          {id ? 'Save changes' : 'Add staff'}
        </Btn>
      </FormActions>
    </Form>
  )
}
