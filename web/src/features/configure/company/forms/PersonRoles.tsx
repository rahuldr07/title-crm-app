import { useState } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { Btn } from '@/shared/ui/Button'
import { Label } from '@/shared/ui/Card'
import { Select } from '@/shared/ui/Controls'
import { DatePicker } from '@/shared/ui/DatePicker'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useConfirm } from '@/shared/ui/Confirm'
import { now } from '@/shared/lib/clock'
import { TZ2, fmtDate, iso, parseIso } from '@/shared/lib/format'
import { setJobRole, setSecondRole, useRoles } from '@/domain/auth/roles'
import { OWNER_ROLE, effectiveAccess, grantsOf, roleOf, unionGrants } from '@/domain/auth/permissions'
import { PERMISSIONS } from '@/domain/auth/registry'
import { scopeWord } from '@/domain/auth/grants'
import { useSession } from '@/domain/auth/SessionProvider'
import { companyStore } from '@/domain/company/companyStore'
import { useStoreSlice } from '@/shared/lib/store'
import { personById, useStaff } from '@/domain/people/roster'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { changesOf } from '@/shared/editors/roleImpact'

export function PersonRoles({ personId, onDone }: { personId: string; onDone: (spec: ToastSpec) => void }) {
  const { me } = useSession()
  const roles = useRoles()
  useStaff()
  const held = useStoreSlice(companyStore, (c) => c.second?.[personId])
  const ask = useConfirm()
  const person = personById(personId)
  const [job, setJob] = useState(person?.r ?? '')
  const [extra, setExtra] = useState(held?.r ?? '')
  const [until, setUntil] = useState<Date | null>(held?.until ? parseIso(held.until) : null)
  if (!person) return <Note>That person is no longer on file.</Note>

  const options = roles.map((r) => [r.id, r.n] as const)
  const untilKey = until ? iso(until) : null
  const before = grantsOf(person)
  const after = unionGrants([roleOf(job), ...(extra && (!untilKey || untilKey >= iso(now())) ? [roleOf(extra)] : [])])
  const { gains, loses } = changesOf(before, after)
  const dirty = job !== person.r || extra !== (held?.r ?? '') || untilKey !== (held?.until ?? null)

  const save = () =>
    ask({
      intent: 'check',
      title: `Change ${person.n}'s access?`,
      body: 'It applies straight away: their menu, screens and buttons change the next time they look.',
      facts: [
        ...(gains.length ? ([[`${person.n} gains`, gains.join('; ')]] as [string, string][]) : []),
        ...(loses.length ? ([[`${person.n} loses`, loses.join('; ')]] as [string, string][]) : []),
        ...(!gains.length && !loses.length ? ([['Access', 'No change to what they can do']] as [string, string][]) : []),
      ],
      reason: { label: 'Why', placeholder: 'e.g. Cover while the HR manager is away' },
      confirm: 'Change access',
      cancel: 'Keep as it is',
      onConfirm: (reason) => {
        const a = job !== person.r ? setJobRole(me, personId, job, reason ?? '') : null
        if (a) throw new Refusal(a)
        const b = extra !== (held?.r ?? '') || untilKey !== (held?.until ?? null) ? setSecondRole(me, personId, extra || null, extra ? untilKey : null, reason ?? '') : null
        if (b) throw new Refusal(b)
        onDone({ title: 'Access changed', rec: person.n, text: `Gains ${gains.length}, loses ${loses.length}` })
      },
    })

  const rows = effectiveAccess(person)
  return (
    <>
      <Fields>
        <Field label="Job role" hint="Everyone has exactly one.">
          <Select field value={job} onChange={setJob} options={options} />
        </Field>
        <Field label="Second role" hint="Optional, for someone doing two jobs or covering for someone.">
          <Select field value={extra} onChange={setExtra} options={[['', 'None'] as const, ...options.filter(([id]) => id !== job && id !== OWNER_ROLE)]} />
        </Field>
        {extra ? (
          <Field label="Second role ends" hint="Leave empty to keep it. On that day it ends by itself.">
            <DatePicker field zone={TZ2} value={until} onChange={setUntil} min={now()} />
          </Field>
        ) : null}
      </Fields>
      {dirty ? (
        <Note top={10} size="small">
          {gains.length ? `${person.n} gains: ${gains.join('; ')}. ` : ''}
          {loses.length ? `${person.n} loses: ${loses.join('; ')}.` : ''}
          {!gains.length && !loses.length ? 'No change to what they can do.' : ''}
        </Note>
      ) : null}
      <FormActions>
        <Btn disabled={!dirty} why="Change a role first." onClick={save}>
          Save access
        </Btn>
      </FormActions>

      <div className="mt-4.5">
        <Label>Effective access</Label>
      </div>
      {rows.length ? (
        <ul className="mt-2 grid gap-1 text-13">
          {rows.map((x) => (
            <li key={x.k}>
              {PERMISSIONS[x.k].label} ({scopeWord(x.sc)}) · from{' '}
              {x.from.map((f) => (f.until ? `${f.n} until ${fmtDate(parseIso(f.until))}` : f.n)).join(' and ')}
            </li>
          ))}
        </ul>
      ) : (
        <Note top={8}>Only self-service.</Note>
      )}
      <Note top={8} size="small">
        Everyone also has self-service: their own profile, punch, requests and payslips.
      </Note>
    </>
  )
}
