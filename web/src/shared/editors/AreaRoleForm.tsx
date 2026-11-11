import { useState } from 'react'
import { Tabs } from '@/shared/ui/Tabs'
import { Refusal } from '@/shared/lib/refusal'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Label } from '@/shared/ui/Card'
import { Input, Select } from '@/shared/ui/Controls'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { useConfirm } from '@/shared/ui/Confirm'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { isDuplicateName } from '@/shared/lib/forms'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { TZ, fmtDate, fmtDT, parseIso } from '@/shared/lib/format'
import { saveRole, useRoleLog, useRoles, usePerms } from '@/domain/auth/roles'
import { OWNER_ROLE, grantsOf, roleGrants } from '@/domain/auth/permissions'
import { TEMPLATES, beyondHeld, seedCaps, type Grants } from '@/domain/auth/grants'
import { MODULES, POWERS, SENSITIVE, countHeld, summarise } from '@/domain/auth/modules'
import { PERMISSIONS } from '@/domain/auth/registry'
import { useSession } from '@/domain/auth/SessionProvider'
import { useStaff, whoName } from '@/domain/people/roster'
import { useStoreSlice } from '@/shared/lib/store'
import { companyStore } from '@/domain/company/companyStore'
import { RoleGrid } from './RoleGrid'
import { RoleSwitches } from './RoleSwitches'
import { areaRoleSchema } from './areaRoleSchema'
import { impactFacts } from './roleImpact'
import { UNENFORCED_SCOPE, areaCell } from '@/domain/auth/areaAccess'

type Tab = 'Modules' | 'Sensitive data' | 'Admin powers'

const FLOORS = 'Always applies, whatever the role: nobody decides their own request, approves work they prepared or changed, or counts a petty-cash box they look after.'

export function AreaRoleForm({
  id,
  onCancel,
  onDone,
  onRemove,
}: {
  id?: string | undefined
  onCancel: () => void
  onDone: (spec: ToastSpec, roleId: string) => void
  onRemove: (id: string) => void
}) {
  const roles = useRoles()
  const perms = usePerms()
  const staff = useStaff()
  const second = useStoreSlice(companyStore, (c) => c.second ?? {})
  const log = useRoleLog()
  const { me } = useSession()
  const ask = useConfirm()
  const alert = useFormAlert()
  const r = roles.find((x) => x.id === id)
  const owner = id === OWNER_ROLE
  const [g, setG] = useState<Grants>(r ? roleGrants(r) : {})
  const [start, setStart] = useState('empty')
  const [tab, setTab] = useState<Tab>('Modules')
  const summary = MODULES.flatMap((m) =>
    m.rows.flatMap((row) => {
      const cell = summarise(g, row) ? areaCell(g, row.area) : null
      return cell ? [`${row.label}: ${cell.text}`] : []
    }),
  )
  const extras = [...SENSITIVE, ...POWERS].filter((k) => g[k]).map((k) => PERMISSIONS[k].label)
  const form = useZodForm(
    areaRoleSchema((name) => isDuplicateName(roles, name, (x) => x.n, (x) => x.id === id)),
    { n: r?.n ?? '', desc: r?.desc ?? '' },
  )
  const holders = id ? staff.filter((s) => s.active !== false && (s.r === id || second[s.id]?.r === id)) : []
  const words = seedCaps(g).map((k) => perms.find((p) => p.k === k)?.n ?? k)
  const startFrom = (v: string) => {
    setStart(v)
    const t = TEMPLATES.find((x) => `t:${x.key}` === v)
    const copy = roles.find((x) => `c:${x.id}` === v)
    setG(t ? t.g : copy ? roleGrants(copy) : {})
    if (t && !form.getValues('n')) form.setValue('n', t.n)
    if (t && !form.getValues('desc')) form.setValue('desc', t.desc)
  }

  return (
    <Form
      form={form}
      onSubmit={({ n, desc }) => {
        if (!owner && !Object.keys(g).length) return alert.fail('A role that can do nothing is not much use. Tick at least one action.')
        const k = owner ? null : beyondHeld(grantsOf(me), r ? roleGrants(r) : {}, g)
        if (k)
          return alert.fail(
            `You do not hold “${PERMISSIONS[k].label}” that widely yourself, so you cannot give it or take it away. The owner can.`,
          )
        ask({
          intent: 'check',
          title: id ? `Save ${n}?` : `Create ${n}?`,
          body: id ? 'The change applies to everyone who holds the role, straight away.' : 'A new role changes nothing until you give it to someone.',
          facts: impactFacts(holders, r ? roleGrants(r) : {}, g, !id),
          reason: { label: 'Why', placeholder: 'e.g. Cover while the HR manager is away' },
          confirm: id ? 'Save role' : 'Create role',
          cancel: 'Keep editing',
          onConfirm: (reason) => {
            const saved = saveRole(me, { n, desc, p: r?.p ?? [], g, lock: r?.lock }, id, reason ?? '')
            if (saved.id === null) throw new Refusal(saved.refused)
            onDone({ title: id ? 'Role saved' : 'Role created', rec: n }, saved.id)
          },
        })
      }}
    >
      <FormAlert alert={alert} bottom={14} />
      <Fields>
        {!id ? (
          <Field label="Start from" wide>
            <Select
              field
              value={start}
              onChange={startFrom}
              options={[
                ['empty', 'Start empty'] as const,
                ...TEMPLATES.map((t) => [`t:${t.key}`, `Template: ${t.n}`] as const),
                ...roles.map((x) => [`c:${x.id}`, `Copy of ${x.n}`] as const),
              ]}
            />
          </Field>
        ) : null}
        <Field label="Name" name="n" hint={r?.lock ? 'Call it whatever suits you. It cannot be deleted.' : undefined}>
          <Input field id="ar-n" placeholder="e.g. HR approver" autoComplete="off" />
        </Field>
        <Field label="What it is for" name="desc">
          <Input field id="ar-d" placeholder="One line" autoComplete="off" />
        </Field>
      </Fields>

      {owner ? (
        <Banner tone="info" margin="16px 0 0" title={<span className="text-13">The owner holds everything</span>}>
          <span className="text-13">
            Every permission at its widest scope, including ones added later. Its name can change; what it can do cannot,
            so someone can always undo a mistake.
          </span>
        </Banner>
      ) : null}

      <div className="mt-4.5">
        <Tabs<Tab>
          tabs={[
            ['Modules', null],
            ['Sensitive data', countHeld(g, SENSITIVE) || null],
            ['Admin powers', countHeld(g, POWERS) || null],
          ]}
          value={tab}
          onChange={setTab}
        >
          {tab === 'Modules' ? (
            <RoleGrid g={g} onChange={setG} locked={owner} />
          ) : (
            <>
              <Note top={0} size="small">
                {tab === 'Sensitive data'
                  ? 'Extra data inside screens the role can already open. Leave these off unless the job needs them.'
                  : 'Powers over the whole company and its security. Each change is logged, and some ask for a passkey.'}
              </Note>
              <RoleSwitches keys={tab === 'Sensitive data' ? SENSITIVE : POWERS} g={g} onChange={setG} locked={owner} />
            </>
          )}
        </Tabs>
      </div>
      {Object.values(g).includes('department') ? (
        <Note top={8} size="small">
          {UNENFORCED_SCOPE}
        </Note>
      ) : null}
      <Note top={8} size="small">
        {FLOORS}
      </Note>

      <div className="mt-4.5">
        <Label>People with this role can…</Label>
      </div>
      {summary.length || extras.length ? (
        <ul className="mt-2 grid list-disc gap-1 pl-5 text-13">
          {summary.map((x) => (
            <li key={x}>{x}</li>
          ))}
          {extras.length ? <li>Also: {extras.map((x) => x.toLowerCase()).join('; ')}</li> : null}
        </ul>
      ) : (
        <Note top={8}>Nothing yet. Tick an action in the grid above.</Note>
      )}
      <Note top={8} size="small">
        Everyone also has self-service: their own profile, punch, requests and payslips. On this demo the screens check{' '}
        {words.length ? words.map((w) => w.toLowerCase()).join(', ') : 'nothing beyond self-service'}.
      </Note>

      <div className="mt-4.5">
        <Label>Who has this role</Label>
      </div>
      <Note top={8} size="small">
        {holders.length
          ? holders
              .map((s) => {
                const extra = second[s.id]
                return extra?.r === id ? `${s.n} (second role${extra?.until ? `, until ${fmtDate(parseIso(extra.until))}` : ''})` : s.n
              })
              .join(', ')
          : 'Nobody yet. Give it to someone from the list of who holds each role.'}
      </Note>

      {id && log.some((e) => e.role === id) ? (
        <>
          <div className="mt-4.5">
            <Label>History</Label>
          </div>
          <ul className="mt-2 grid gap-1 text-13">
            {log
              .filter((e) => e.role === id)
              .slice(0, 8)
              .map((e) => (
                <li key={`${e.at.getTime()}-${e.t}`}>
                  {fmtDT(e.at)} {TZ} · {whoName(e.by)} · {e.t}
                </li>
              ))}
          </ul>
        </>
      ) : null}

      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        {id && !r?.lock ? (
          <Btn variant="destructive" onClick={() => onRemove(id)}>
            Remove
          </Btn>
        ) : null}
        <Btn submit>{id ? 'Save role' : 'Create role'}</Btn>
      </FormActions>
    </Form>
  )
}
