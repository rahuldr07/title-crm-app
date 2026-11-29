import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { useSession } from '@/domain/auth/SessionProvider'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useUi } from '@/shared/ui/UiProvider'
import { useRoles, usePerms } from '@/domain/auth/roles'
import { useStaff } from '@/domain/people/roster'
import { useRoleRemoval } from '@/shared/editors/useRoleRemoval'
import { useGo } from '@/shared/hooks/useGo'
import { PersonRoles } from '@/features/configure/company/forms/PersonRoles'
import { Fragment } from 'react'
import { AREA_KEYS } from '@/domain/auth/grants'
import { MODULES, POWERS, SENSITIVE, countHeld } from '@/domain/auth/modules'
import { roleGrants } from '@/domain/auth/permissions'
import { areaCell, cellText } from '@/domain/auth/areaAccess'
import { companyStore } from '@/domain/company/companyStore'
import { useStoreSlice } from '@/shared/lib/store'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ServerRoleForm, useServerRoleRemoval } from '@/shared/editors/ServerRoleForm'
import { useStaffBook } from '@/domain/people/staffBook'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { CellButton, MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { cx } from '@/shared/ui/style'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { ShowAll } from '@/shared/ui/ShowAll'
import type { ChipKind, Person } from '@/data/types'
import { Tip } from '@/shared/ui/Tip'

type Level = 'View' | 'Work' | 'Approve' | 'Full'
const LEVEL_CHIP: Record<Level, ChipKind> = { View: 'n', Work: 'b', Approve: 'v', Full: 'r' }
const levelOf = (words: string): Level => (/Configure|admin power/.test(words) ? 'Full' : /Approve/.test(words) ? 'Approve' : /Edit|Create/.test(words) ? 'Work' : 'View')

const HOLDER_CAP = 6

function Holders({ people, tag, onOpen }: { people: Person[]; tag: (p: Person) => string; onOpen: (id: string) => void }) {
  const list = useCappedList(people, { cap: HOLDER_CAP, keyOf: (p) => p.id })
  return (
    <>
      <span className="flex flex-wrap gap-1.5">
        {list.shown.map((s) => (
          <Btn key={s.id} variant="outline" size="sm" title={`Access for ${s.n}`} onClick={() => onOpen(s.id)}>
            {s.n}
            {tag(s)}
          </Btn>
        ))}
      </span>
      <ShowAll list={list} noun="people" />
    </>
  )
}

function Roles() {
  const { openModal, closeModal, closeAll, toast } = useUi()
  const { authority } = useSession()
  const phone = useMediaQuery('(max-width: 639px)')
  const navigate = useGo()
  const ROLELIST = useRoles()
  const PERMS = usePerms()
  const STAFF = useStaff()
  const staffBook = useStaffBook()
  const server = staffBook.server && !staffBook.unread.includes('roles') && staffBook.caps.viewRoles
  const second = useStoreSlice(companyStore, (c) => c.second ?? {})
  const today = iso(now())
  const holders = (id: string) => STAFF.filter((s) => s.r === id && s.active !== false)
  const covering = (id: string) =>
    STAFF.filter((s) => s.active !== false && second[s.id]?.r === id && (!second[s.id]?.until || (second[s.id]?.until ?? '') >= today))
  const cells = Object.fromEntries(ROLELIST.map((r) => [r.id, Object.fromEntries(AREA_KEYS.map((a) => [a, areaCell(roleGrants(r), a)]))]))
  const anyWide = Object.values(cells).some((row) => Object.values(row).some((c) => c?.wide))
  const access = (personId: string) =>
    openModal({
      title: `Access for ${STAFF.find((s) => s.id === personId)?.n ?? ''}`,
      body: <PersonRoles personId={personId} onDone={(m) => { closeModal(); toast(m) }} />,
    })

  const exportRoles = () =>
    downloadCSV(csvName('roles'), [
      ...(server
        ? [['Permission', 'Key', ...ROLELIST.map((r) => r.n)], ...PERMS.map((p) => [p.n, p.k, ...ROLELIST.map((r) => (r.p.includes(p.k) ? 'yes' : 'no'))])]
        : [
            ['Module', 'Sub-module', ...ROLELIST.map((r) => r.n)],
            ...MODULES.flatMap((m) => m.rows.map((row) => [m.label, row.label, ...ROLELIST.map((r) => cellText(cells[r.id]?.[row.area] ?? null))])),
            ['Extra', 'Sensitive data', ...ROLELIST.map((r) => `${countHeld(roleGrants(r), SENSITIVE)} of ${SENSITIVE.length}`)],
            ['Extra', 'Admin powers', ...ROLELIST.map((r) => `${countHeld(roleGrants(r), POWERS)} of ${POWERS.length}`)],
          ]),
      [],
      ['Role', 'Description', 'People', 'Holders'],
      ...ROLELIST.map((r) => [
        r.n,
        r.desc ?? '',
        holders(r.id).length,
        holders(r.id).map((s) => s.n).join(', '),
      ]),
    ])

  const editRole = (id?: string) =>
    server ? openModal({
      title: id ? `Edit ${ROLELIST.find((r) => r.id === id)?.n ?? ''}` : 'Add a role',
      body: (
        <ServerRoleForm id={id} onCancel={closeModal} onRemove={(x) => confirmRemove(x)} onDone={(m) => { closeModal(); toast(m) }} />
      ),
    }) : navigate({ to: '/roles/$roleId', params: { roleId: id ?? 'new' } })

  const removeServer = useServerRoleRemoval()
  const removeLocal = useRoleRemoval()
  const confirmRemove = (id: string) => (server ? removeServer : removeLocal)(id, (m) => { closeAll(); toast(m) })

  return (
    <SettingsSection
      title={`${ROLELIST.length} role${ROLELIST.length === 1 ? '' : 's'}`}
      actions={
        <>
          <Btn
            variant="outline"
            size="sm"
            onClick={() => {
              const out = exportRoles()
              toast({ title: 'File saved', rec: out.name, text: `${server ? `${PERMS.length} permissions` : `${AREA_KEYS.length} areas`}, ${ROLELIST.length} roles` })
            }}
          >
            Export
          </Btn>
          <Btn size="sm" onClick={() => editRole()}>
            ＋ New role
          </Btn>
        </>
      }
    >
      {authority === 'server' && server ? (
        <Banner tone="info" title="The server decides what each role can do">
          Name or remove roles here; what a role can do changes through a reviewed permission change.
        </Banner>
      ) : authority === 'server' ? (
        <Banner tone="warning" title="The server decides what each role can do">
          The roles could not be read from the server, so this table is the bundled seed and edits here do
          not change what anyone can do. Reload to try again.
        </Banner>
      ) : null}

      {!server && anyWide ? (
        <Banner tone="info" title="Department scope works company-wide for now">
          A cell set to “Their department” reaches every department until it is enforced. Each cell shows the most a role may do; point at it for the full list.
        </Banner>
      ) : null}

      {!server ? (
        <Card>
          <MatrixTable label="What each role can do, by module" className="tf-table--snug" {...(phone ? {} : { min: 200 + ROLELIST.length * 150 })}>
            <thead>
              <tr>
                <Th className="min-w-44 max-[639px]:w-[26vw] max-[639px]:min-w-0">Module</Th>
                {ROLELIST.map((r) => (
                  <Th key={r.id} className="text-center min-w-30 max-[639px]:min-w-0 max-[639px]:whitespace-normal">
                    <CellButton title={`Edit ${r.n}`} onClick={() => editRole(r.id)}>
                      {r.n}
                    </CellButton>
                    <div className="text-xs font-normal normal-case tracking-normal">
                      {holders(r.id).length + covering(r.id).length}
                    </div>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MODULES.map((m) => (
                <Fragment key={m.key}>
                  <tr>
                    <Th scope="colgroup" colSpan={ROLELIST.length + 1}>
                      {m.label}
                    </Th>
                  </tr>
                  {m.rows.map((row) => (
                    <tr key={row.area}>
                      <td>{row.label}</td>
                      {ROLELIST.map((r) => {
                        const c = cells[r.id]?.[row.area]
                        return (
                          <td key={r.id} className="text-center text-13">
                            {c ? (
                              <Tip text={c.scope ? `${c.words} · ${c.scope.toLowerCase()}` : c.words}>
                                <span className="inline-flex flex-col items-center gap-0.5">
                                  <Chip kind={LEVEL_CHIP[levelOf(c.words)]}>{levelOf(c.words)}</Chip>
                                  {c.scope ? <span className="text-xs">{c.scope}</span> : null}
                                  <span className="tf-sr-only">: {c.words}</span>
                                </span>
                              </Tip>
                            ) : (
                              <span aria-label="None">—</span>
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr>
                <Th scope="colgroup" colSpan={ROLELIST.length + 1}>
                  Extra
                </Th>
              </tr>
              {(
                [
                  ['Sensitive data', SENSITIVE],
                  ['Admin powers', POWERS],
                ] as const
              ).map(([label, keys]) => (
                <tr key={label}>
                  <td>{label}</td>
                  {ROLELIST.map((r) => (
                    <td key={r.id} className="text-center text-13">
                      {countHeld(roleGrants(r), keys) ? `${countHeld(roleGrants(r), keys)} of ${keys.length}` : '—'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </MatrixTable>
        </Card>
      ) : null}

      {server ? (
      <Card>
        <MatrixTable label="Which roles hold each permission" className="tf-table--snug" {...(phone ? {} : { min: 240 + ROLELIST.length * 110 })}>
          <thead>
            <tr>
              <Th className="min-w-60 max-[639px]:w-[34vw] max-[639px]:min-w-0">Permission</Th>
              {ROLELIST.map((r) => (
                <Th key={r.id} className="text-center min-w-25 max-[639px]:min-w-0 max-[639px]:whitespace-normal">
                  <CellButton title={`Edit ${r.n}`} onClick={() => editRole(r.id)}>
                    {r.n}
                  </CellButton>
                  <div
                    className="text-xs font-normal normal-case tracking-normal"
                  >
                    {holders(r.id).length}
                  </div>
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMS.map((p) => (
              <tr key={p.k} className={p.never ? 'is-flagged' : undefined}>
                <td>
                  {p.n}
                  {p.never ? (
                    <div className="text-13">
                      No role can hold this. A blocking rule is not configurable away.
                    </div>
                  ) : p.sys ? null : (
                    <div className="text-13">
                      Added here: a label, not yet wired to anything
                    </div>
                  )}
                </td>
                {ROLELIST.map((r) => (
                  <td
                    key={r.id}
                    className={cx(r.p.includes(p.k) ? 'text-success-text' : '', 'text-center')}
                  >
                    <span aria-hidden="true">{r.p.includes(p.k) ? '✓' : '—'}</span>
                    <span className="sr-only">{r.p.includes(p.k) ? 'holds it' : 'does not hold it'}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </MatrixTable>
      </Card>
      ) : null}

      <Card>
        <CardHead
          title="Who holds each role"
          actions={
            !server ? (
              <Select
                label="Change someone's access"
                value=""
                options={[['', 'Change someone’s access…'] as const, ...STAFF.filter((s) => s.active !== false).map((s) => [s.id, s.n] as const)]}
                onChange={(id) => id && access(id)}
              />
            ) : undefined
          }
        />
        <List bare>
          {ROLELIST.map((r) => {
            const list = holders(r.id)
            const cover = covering(r.id)
            return (
              <ListItem
                key={r.id}
                icon={<Chip kind={list.length + cover.length ? 'b' : 'n'} plain>{list.length + cover.length}</Chip>}
                title={r.n}
                detail={
                  <>
                    {r.desc}
                    {r.lock ? ' · cannot be deleted' : ''}
                  </>
                }
                below={
                  server ? (
                    <span className="text-13">{list.length ? list.map((s) => s.n).join(', ') : 'nobody holds this role'}</span>
                  ) : list.length + cover.length ? (
                    <Holders
                      people={[...list, ...cover]}
                      onOpen={access}
                      tag={(s) => {
                        const until = second[s.id]?.r === r.id ? second[s.id]?.until : undefined
                        return second[s.id]?.r === r.id ? (until ? ` · second role until ${fmtDate(parseIso(until))}` : ' · second role') : ''
                      }}
                    />
                  ) : (
                    <span className="text-13">Nobody holds this role yet. Open a person to give it to them.</span>
                  )
                }
                right={
                  <Btn variant="outline" size="sm" onClick={() => editRole(r.id)}>
                    Edit
                  </Btn>
                }
              />
            )
          })}
        </List>
      </Card>
    </SettingsSection>
  )
}

export default function RolesSection() {
  return (
    <RequireCap cap="people">
      <Roles />
    </RequireCap>
  )
}
