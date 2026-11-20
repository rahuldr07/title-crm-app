import { useStageName } from '@/domain/company/naming'
import { usePayCfg } from '@/domain/company/company'
import { useState } from 'react'
import { useController, useWatch } from 'react-hook-form'
import { Btn } from '@/shared/ui/Button'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { Checkbox, Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Inline, Note } from '@/shared/ui/Layout'
import { Label } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { AVAIL } from '@/data/people'
import { STAGES } from '@/data/org'
import { inr } from '@/domain/company/money'
import { fmtDate, fmtUsDate, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { saveStaff, useStaff, findPerson } from '@/domain/people/roster'
import { useRoles } from '@/domain/auth/roles'
import { useSession } from '@/domain/auth/SessionProvider'
import type { Saved } from '@/domain/auth/permissions'
import type { Person } from '@/data/types'
import { bankFor, newPerson, suggestedEmail } from '@/domain/people/people'
import { staffSchema, type StaffValues } from './staffSchema'
import type { ToastSpec } from '@/shared/lib/toastSpec'

export type StaffSave = (next: Person) => Saved

export function StaffForm({
  id,
  draft,
  save,
  onCancel,
  onDone,
  onRemove,
  onNewRole,
}: {
  id?: string | undefined
  draft?: Partial<Person> | null | undefined
  save?: StaffSave | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec) => void
  onRemove: (id: string) => void
  onNewRole: (typed: Partial<Person>) => void
}) {
  const staff = useStaff()
  const roles = useRoles()
  const pay = usePayCfg()
  const { me } = useSession()
  const stageName = useStageName()

  const rec = findPerson(staff, id)
  const s = { ...(rec ?? {}), ...(draft ?? {}) } as Partial<Person>

  const form = useZodForm(staffSchema(staff, id, rec), {
    name: s.n ?? '',
    mail: s.e ?? suggestedEmail(s.n),
    r: s.r ?? 'staff',
    cap: String(s.cap ?? 16),
    avail: s.avail ?? 'ok',
    active: s.active === false ? '0' : '1',
    dep: s.dep ?? [],
    mob: s.mob ?? '',
    addr: s.addr ?? '',
    emgN: s.emg?.n ?? '',
    emgRel: s.emg?.rel ?? '',
    emgMob: s.emg?.mob ?? '',
    ctc: s.ctc ? String(s.ctc) : '',
    doj: s.doj ? fmtUsDate(s.doj) : '',
    acct: s.bank?.acct ?? '',
    ifsc: s.bank?.ifsc ?? '',
    pan: s.pan ?? '',
    uan: s.uan ?? '',
    esicNo: s.esicNo ?? '',
    aadhaar: s.aadhaar ?? '',
  })
  const { field: dep } = useController({ control: form.control, name: 'dep' })
  const role = useWatch({ control: form.control, name: 'r' })
  const alert = useFormAlert()
  const [step, setStep] = useState<1 | 2>(1)
  const first = !id && step === 1
  const second = !!id || step === 2
  const next = async () => {
    if (await form.trigger(['name', 'mail', 'r', 'cap', 'doj', 'dep'])) setStep(2)
  }

  const typed = (): Partial<Person> => {
    const v = form.getValues()
    return { n: v.name, e: v.mail, r: v.r, cap: Math.max(0, parseInt(v.cap, 10) || 0), avail: v.avail, active: v.active === '1', dep: v.dep }
  }

  const submit = ({ name, mail, emgN, emgRel, emgMob, ctc, acct, ifsc, ...v }: StaffValues) => {
    const next: Person = {
      ...(rec ?? newPerson()),
      ...v,
      n: name,
      e: mail,
      emg: { n: emgN, rel: emgRel, mob: emgMob },
      ctc: ctc ? Number(ctc) : undefined,
      bank: bankFor(name, acct, ifsc, rec?.bank),
      conflict: false,
    }
    const saved = save ? save(next) : saveStaff(me, next, id)
    if (saved.id === null) return alert.fail(saved.refused)
    onDone({ title: id ? 'Staff saved' : 'Person added', rec: name })
  }

  const roleDesc = roles.find((r) => r.id === role)?.desc ?? ''

  return (
    <Form form={form} onSubmit={submit}>
      <FormAlert alert={alert} bottom={14} />
      {id ? null : <Note margin="0 0 12px">{step === 1 ? 'Step 1 of 2 · Who they are' : 'Step 2 of 2 · Pay and papers. You can add these later from their page.'}</Note>}
      {id || step === 1 ? (
        <>
          <Fields>
            <Field label="Full name" name="name">
              <Input field id="s-n" placeholder="e.g. Meera Nair" autoComplete="off" />
            </Field>
            <Field label="Email" name="mail">
              <Input field id="s-e" type="email" placeholder="name@company.com" autoComplete="off" />
            </Field>
            <Field label="Role" id="s-r" name="r" hint={roleDesc}>
              <Inline align={false} gap={7}>
                <Select field style={{ flex: 1 }} options={roles.map((r) => [r.id, r.n] as const)} />
                <Btn
                  variant="outline"
                  size="sm"
                  className="flex-none"
                  title="Create a role without leaving this form"
                  onClick={() => onNewRole(typed())}
                >
                  ＋ New
                </Btn>
              </Inline>
            </Field>
            <Field label="Tasks a day" name="cap" hint="Assignment never gives them more than this.">
              <Input field mono id="s-c" type="number" min={0} max={99} />
            </Field>
            <Field label={id ? 'Date of joining' : 'Start date'} name="doj" hint="Drives the first month’s pro-rata, leave accrual and gratuity.">
              <DatePicker field id="s-doj" zone={TZ2} placeholder={fmtDate(now())} />
            </Field>
            {id ? (
              <>
                <Field label="Today" name="avail">
                  <Select field id="s-av" options={Object.entries(AVAIL).map(([k, v]) => [k as Person['avail'], v[0]] as const)} />
                </Field>
                <Field label="Employment" name="active">
                  <Select
                    field
                    id="s-ac"
                    options={[
                      ['1', 'Active'],
                      ['0', 'Disabled'],
                    ]}
                  />
                </Field>
        </>
      ) : null}
      </Fields>

      <div className="mt-4.5">
        <Label>Department</Label>
      </div>
      <List>
        {STAGES.map((x) => (
          <ListItem
            key={x}
            title={
              <Field layout="wrap" className="flex cursor-pointer items-center gap-3" label={stageName(x)}>
                <Checkbox
                  field
                  checked={dep.value.includes(x)}
                  onChange={(e) => dep.onChange(e.target.checked ? [x] : [])}
                />
              </Field>
            }
          />
        ))}
      </List>

      <Note top={12}>One department per person. To move someone, tick their new department.</Note>
        </>
      ) : null}
      {second ? (
        <>

          <div className="mt-4.5">
            <Label>Contact</Label>
          </div>
          <Fields>
            <Field label="Mobile" name="mob">
              <Input field mono id="s-mob" placeholder="+91 98765 43210" autoComplete="off" />
            </Field>
            <Field label="Address" wide name="addr">
              <Input field id="s-addr" placeholder="Street, area, city, PIN" autoComplete="off" />
            </Field>
          </Fields>

          <div className="mt-4.5">
            <Label>In an emergency</Label>
          </div>
          <Note margin="-4px 0 10px">
            The one part of a personnel record read in a hurry, by someone who has never opened it
            before.
          </Note>
          <Fields>
            <Field label="Who to call" name="emgN">
              <Input field id="s-en" placeholder="Full name" autoComplete="off" />
            </Field>
            <Field label="Relationship" name="emgRel">
              <Input field id="s-er" placeholder="Spouse" autoComplete="off" />
            </Field>
            <Field label="Their number" name="emgMob">
              <Input field mono id="s-em" placeholder="+91 98765 43210" autoComplete="off" />
            </Field>
          </Fields>

          <div className="mt-4.5">
            <Label>Pay and statutory</Label>
          </div>
          <Note margin="-4px 0 10px">
            Payroll cannot run without these. No joining date makes the first month and gratuity wrong;
            no account number means the bank file has nowhere to send the money.
          </Note>
          <Fields>
            <Field label="Cost to company" id="s-ctc" name="ctc" hint="A year. Basic, HRA, PF and gratuity are all derived from it.">
              <Inline gap={8}>
                <span>{pay.sym}</span>
                <Input field mono type="number" min={0} step={1000} placeholder="360000" />
              </Inline>
            </Field>
            <Field label="Bank account" name="acct" deps={['ifsc']}>
              <Input field mono id="s-acct" placeholder="50100012345678" autoComplete="off" />
            </Field>
            <Field label="IFSC" name="ifsc" deps={['acct']}>
              <Input field mono id="s-ifsc" placeholder="HDFC0000123" autoComplete="off" />
            </Field>
            <Field label="PAN" name="pan" hint="Without it TDS comes off at the higher rate and Form 16 cannot be issued.">
              <Input field mono id="s-pan" placeholder="ABCPS1234D" autoComplete="off" />
            </Field>
            <Field label="UAN" name="uan" hint="Their provident fund number, which follows them between employers.">
              <Input field mono id="s-uan" placeholder="100123456789" autoComplete="off" />
            </Field>
            <Field
              label="ESIC number"
              name="esicNo"
              hint={`Only applies below the ${inr(pay.esiGrossLimit)} gross limit, but keep it on file either way.`}
            >
              <Input field mono id="s-esic" placeholder="3100123456789" autoComplete="off" />
            </Field>
            <Field label="Aadhaar" name="aadhaar" hint="Held because PF and ESIC filings ask for it. Shown masked everywhere else.">
              <Input field mono id="s-aad" placeholder="1234 5678 9012" autoComplete="off" />
            </Field>
          </Fields>
        </>
      ) : null}

      <FormActions>
        {id ? (
          <Btn variant="destructive" className="mr-auto" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        {first ? (
          <>
            <Btn variant="outline" onClick={onCancel}>
              Cancel
            </Btn>
            <Btn onClick={() => void next()}>Next: pay and papers</Btn>
          </>
        ) : (
          <>
            {id ? (
              <Btn variant="outline" onClick={onCancel}>
                Cancel
              </Btn>
            ) : (
              <Btn variant="outline" onClick={() => setStep(1)}>
                Back
              </Btn>
            )}
            <Btn submit>{id ? 'Save changes' : 'Add a person'}</Btn>
          </>
        )}
      </FormActions>
    </Form>
  )
}
