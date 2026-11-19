import { useRef, useState } from 'react'
import { useBlocker } from '@tanstack/react-router'
import { Tabs } from '@/shared/ui/Tabs'
import { Refusal } from '@/shared/lib/refusal'
import { Banner } from '@/shared/ui/Banner'
import { Btn, Press } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Select } from '@/shared/ui/Controls'
import { Input } from '@/shared/ui/Input'
import { Field, Fields, Form, FormActions, FormAlert } from '@/shared/ui/Form'
import { Note } from '@/shared/ui/Layout'
import { Avatar } from '@/shared/ui/Avatar'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { useGo } from '@/shared/hooks/useGo'
import { useConfirm } from '@/shared/ui/Confirm'
import { useFormAlert } from '@/shared/hooks/useFormAlert'
import { useZodForm } from '@/shared/hooks/useZodForm'
import { isDuplicateName } from '@/shared/lib/forms'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { TZ, fmtDate, fmtDT, parseIso } from '@/shared/lib/format'
import { saveRole, useRoleLog, useRoles, usePerms } from '@/domain/auth/roles'
import { OWNER_ROLE, grantsOf, roleGrants } from '@/domain/auth/permissions'
import { TEMPLATES, beyondHeld, seedCaps, type Grants } from '@/domain/auth/grants'
import { MODULES, POWERS, SENSITIVE, countHeld, moduleCount, summarise } from '@/domain/auth/modules'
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

const FLOORS = 'Whatever the role, nobody decides their own request, approves work they prepared or changed, or counts a petty-cash box they look after.'

const Side = ({ children }: { children: string }) => <h2 className="mb-2 text-sm font-semibold">{children}</h2>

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
  const go = useGo()
  const { confirmLeave } = useUi()
  const done = useRef(false)
  const r = roles.find((x) => x.id === id)
  const owner = id === OWNER_ROLE
  const [g, setG] = useState<Grants>(r ? roleGrants(r) : {})
  const [start, setStart] = useState('empty')
  const [tab, setTab] = useState<Tab>('Modules')
  const form = useZodForm(
    areaRoleSchema((name) => isDuplicateName(roles, name, (x) => x.n, (x) => x.id === id)),
    { n: r?.n ?? '', desc: r?.desc ?? '' },
  )
  const summary = MODULES.flatMap((m) =>
    m.rows.flatMap((row) => {
      const cell = summarise(g, row) ? areaCell(g, row.area) : null
      return cell ? [[row.label, cell.text] as const] : []
    }),
  )
  const extras = [...SENSITIVE, ...POWERS].filter((k) => g[k]).map((k) => PERMISSIONS[k].label)
  const held = MODULES.reduce((n, m) => n + moduleCount(g, m)[0], 0)
  const all = MODULES.reduce((n, m) => n + moduleCount(g, m)[1], 0)
  const holders = id ? staff.filter((s) => s.active !== false && (s.r === id || second[s.id]?.r === id)) : []
  const caps = (x: Grants) => Object.entries(x).filter(([, v]) => v).sort().join()
  const changed = caps(g) !== caps(r ? roleGrants(r) : {})
  const unsaved = changed || form.formState.isDirty
  useBlocker({
    shouldBlockFn: () => (unsaved && !done.current ? confirmLeave().then((leave) => !leave) : false),
    enableBeforeUnload: () => unsaved && !done.current,
    disabled: !unsaved,
  })
  const words = seedCaps(g).map((k) => perms.find((p) => p.k === k)?.n ?? k)
  const startFrom = (v: string) => {
    setStart(v)
    const t = TEMPLATES.find((x) => `t:${x.key}` === v)
    const copy = roles.find((x) => `c:${x.id}` === v)
    setG(t ? t.g : copy ? roleGrants(copy) : {})
    if (t && !form.getValues('n')) form.setValue('n', t.n)
    if (t && !form.getValues('desc')) form.setValue('desc', t.desc)
  }
  const starts: [string, string, string][] = [['empty', 'Start empty', 'Tick everything yourself'], ...TEMPLATES.map((t) => [`t:${t.key}`, t.n, t.desc] as [string, string, string])]

  return (
    <Form
      form={form}
      guard={false}
      className="grid items-start gap-(--stack) min-[1081px]:grid-cols-[minmax(0,1fr)_320px]"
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
            done.current = true
            onDone({ title: id ? 'Role saved' : 'Role created', rec: n }, saved.id)
          },
        })
      }}
    >
      <div className="grid min-w-0 gap-4">
        {!id ? (
          <Card padded>
            <Side>Start from</Side>
            <div className="@container/kpis">
              <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-4" role="group" aria-label="Start from">
                {starts.map(([v, n, d]) => (
                  <Press key={v} label={`Start from ${n}: ${d}`} className="tf-metric tf-kpi" aria-pressed={start === v} onClick={() => startFrom(v)}>
                    <span className="font-semibold">{n}</span>
                    <span className="tf-metric__hint">{d}</span>
                  </Press>
                ))}
              </div>
            </div>
            {roles.length ? (
              <div className="mt-3">
                <Select
                  label="Or copy a role"
                  value={start.startsWith('c:') ? start : ''}
                  options={[['', 'Or copy an existing role…'] as const, ...roles.map((x) => [`c:${x.id}`, `Copy of ${x.n}`] as const)]}
                  onChange={(v) => v && startFrom(v)}
                />
              </div>
            ) : null}
          </Card>
        ) : null}

        <Card padded>
          <FormAlert alert={alert} bottom={14} />
          <Fields>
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
        </Card>

        <Tabs<Tab>
          tabs={[
            ['Modules', held || null],
            ['Sensitive data', countHeld(g, SENSITIVE) || null],
            ['Admin powers', countHeld(g, POWERS) || null],
          ]}
          value={tab}
          onChange={setTab}
        >
          {tab === 'Modules' ? (
            <RoleGrid key={start} g={g} onChange={setG} locked={owner} />
          ) : (
            <Card padded>
              <Note top={0} size="small">
                {tab === 'Sensitive data'
                  ? 'Extra data inside screens the role can already open. Leave these off unless the job needs them.'
                  : 'Powers over the whole company and its security. Each change is logged, and some ask for a passkey.'}
              </Note>
              <RoleSwitches keys={tab === 'Sensitive data' ? SENSITIVE : POWERS} g={g} onChange={setG} locked={owner} />
            </Card>
          )}
        </Tabs>

        {id && log.some((e) => e.role === id) ? (
          <Card padded>
            <Side>History</Side>
            <ul className="grid gap-1 text-13">
              {log
                .filter((e) => e.role === id)
                .slice(0, 8)
                .map((e) => (
                  <li key={`${e.at.getTime()}-${e.t}`}>
                    {fmtDT(e.at)} {TZ} · {whoName(e.by)} · {e.t}
                  </li>
                ))}
            </ul>
          </Card>
        ) : null}
      </div>

      <aside>
        <Card padded className="sticky top-19">
          <Side>Summary</Side>
          <div className="grid grid-cols-3 gap-2 text-center">
            {(
              [
                ['Actions', held, all],
                ['Sensitive', countHeld(g, SENSITIVE), SENSITIVE.length],
                ['Admin', countHeld(g, POWERS), POWERS.length],
              ] as const
            ).map(([t, a, b]) => (
              <div key={t} className="tf-metric">
                <span className="tf-metric__label">{t}</span>
                <span className="font-semibold">
                  {a}
                  <span className="text-xs font-normal"> / {b}</span>
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4">
            <Side>People with this role can</Side>
          </div>
          {summary.length || extras.length ? (
            <ul className="grid gap-1.5 text-13">
              {summary.map(([n, t]) => (
                <li key={n}>
                  <span className="font-semibold">{n}</span> · {t}
                </li>
              ))}
              {extras.length ? (
                <li>
                  <span className="font-semibold">Also</span> · {extras.map((x) => x.toLowerCase()).join('; ')}
                </li>
              ) : null}
            </ul>
          ) : (
            <Note top={0} size="small">
              Nothing yet. Tick an action in a module.
            </Note>
          )}

          <div className="mt-4">
            <Side>Who holds it</Side>
          </div>
          {holders.length ? (
            <List bare>
              {holders.map((s) => {
                const extra = second[s.id]
                const note = extra?.r === id ? `Second role${extra?.until ? `, until ${fmtDate(parseIso(extra.until))}` : ''}` : s.dep.join(' · ')
                return (
                  <ListItem
                    key={s.id}
                    icon={<Avatar name={s.n} small />}
                    title={s.n}
                    detail={note || undefined}
                    onClick={() => go({ to: '/people/$personId', params: { personId: s.id }, search: { tab: 'Access' } })}
                  />
                )
              })}
            </List>
          ) : (
            <Note top={0} size="small">
              Nobody yet. Give it to someone from their record in People once it is saved.
            </Note>
          )}

          <Note top={12} size="small">
            {FLOORS}
            {Object.values(g).includes('department') ? ` ${UNENFORCED_SCOPE}` : ''} Everyone also keeps self-service; on this demo the
            screens check {words.length ? words.map((w) => w.toLowerCase()).join(', ') : 'nothing beyond self-service'}.
          </Note>

          {changed && id ? (
            <Note top={12} size="small">
              You have unsaved changes on the {r?.n} role.
            </Note>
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
        </Card>
      </aside>
    </Form>
  )
}
