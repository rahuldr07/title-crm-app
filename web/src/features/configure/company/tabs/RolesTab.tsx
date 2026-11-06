import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { useSession } from '@/domain/auth/SessionProvider'
import { Card, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { Chip } from '@/shared/ui/Chip'
import { Select } from '@/shared/ui/Controls'
import { SecHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useRoles, usePerms } from '@/domain/auth/roles'
import { useStaff } from '@/domain/people/roster'
import { useRoleRemoval } from '@/shared/editors/useRoleRemoval'
import { AreaRoleForm } from '@/shared/editors/AreaRoleForm'
import { PersonRoles } from '@/features/configure/company/forms/PersonRoles'
import { AREAS } from '@/domain/auth/registry'
import { AREA_KEYS, rowOf, scopeWord, switchesOf } from '@/domain/auth/grants'
import { roleGrants } from '@/domain/auth/permissions'
import { companyStore } from '@/domain/company/companyStore'
import { useStoreSlice } from '@/shared/lib/store'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ServerRoleForm, useServerRoleRemoval } from '@/shared/editors/ServerRoleForm'
import { useStaffBook } from '@/domain/people/staffBook'
import { PermsManager, type PermView } from '@/features/configure/company/forms/PermsManager'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Note } from '@/shared/ui/Layout'
import { CellButton, MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { cx } from '@/shared/ui/style'

export function RolesTab({
  tenantName,
  isAdmin,
  onOpenStaff,
}: {
  tenantName: string
  isAdmin: boolean
  onOpenStaff: () => void
}) {
  const { openModal, closeModal, closeAll, toast } = useUi()
  const { authority } = useSession()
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
  const cell = (roleId: string, area: (typeof AREA_KEYS)[number]) => {
    const role = ROLELIST.find((r) => r.id === roleId)
    if (!role) return '—'
    const g = roleGrants(role)
    const row = rowOf(g, area)
    if (row.lv === 'none') return switchesOf(area).some((k) => g[k]) ? 'Switches only' : '—'
    return `${row.lv.charAt(0).toUpperCase()}${row.lv.slice(1)} · ${scopeWord(row.sc)}${row.custom ? ' · custom' : ''}`
  }
  const access = (personId: string) =>
    openModal({
      title: `Access for ${STAFF.find((s) => s.id === personId)?.n ?? ''}`,
      body: <PersonRoles personId={personId} onDone={(m) => { closeModal(); toast(m) }} />,
    })

  const exportRoles = () =>
    downloadCSV(csvName('roles'), [
      ['Permission', 'Key', ...ROLELIST.map((r) => r.n)],
      ...PERMS.map((p) => [p.n, p.k, ...ROLELIST.map((r) => (r.p.includes(p.k) ? 'yes' : 'no'))]),
      [],
      ['Role', 'Description', 'People', 'Holders'],
      ...ROLELIST.map((r) => [
        r.n,
        r.desc ?? '',
        holders(r.id).length,
        holders(r.id).map((s) => s.n).join(', '),
      ]),
    ])

  const managePerms = (view: PermView = { at: 'list' }): void => {
    const named = view.at !== 'list' && view.k ? PERMS.find((p) => p.k === view.k)?.n : null
    openModal({
      title: view.at === 'edit' ? (named ? `Edit “${named}”` : 'Add a permission') : 'Permissions',
      body: (
        <PermsManager
          view={view}
          onView={managePerms}
          onClose={closeModal}
          onDone={toast}
        />
      ),
    })
  }

  const editRole = (id?: string) =>
    openModal({
      title: id ? `Edit ${ROLELIST.find((r) => r.id === id)?.n ?? ''}` : 'Add a role',
      body: (
        server ? (
          <ServerRoleForm id={id} onCancel={closeModal} onRemove={(x) => confirmRemove(x)} onDone={(m) => { closeModal(); toast(m) }} />
        ) : (
          <AreaRoleForm id={id} onCancel={closeModal} onRemove={(x) => confirmRemove(x)} onDone={(m) => { closeModal(); toast(m) }} />
        )
      ),
    })

  const removeServer = useServerRoleRemoval()
  const removeLocal = useRoleRemoval()
  const confirmRemove = (id: string) => (server ? removeServer : removeLocal)(id, (m) => { closeAll(); toast(m) })

  return (
    <>
      <SecHead
        sub={`${ROLELIST.length} roles in ${tenantName}`}
        actions={
          <>
            {isAdmin && !server ? (
              <Btn
                variant="outline"
                onClick={() => managePerms()}
              >
                Permissions
              </Btn>
            ) : null}
            <Btn
              variant="outline"
              onClick={() => {
                const out = exportRoles()
                toast({ title: 'File saved', rec: out.name, text: `${PERMS.length} permissions, ${ROLELIST.length} roles` })
              }}
            >
              Export
            </Btn>
            <Btn variant="outline" onClick={onOpenStaff}>
              Open staff list
            </Btn>
            <Btn onClick={() => editRole()}>＋ New role</Btn>
          </>
        }
      />
      {authority === 'server' && server ? (
        <Banner tone="info" title="The server decides what each role can do">
          The table shows what the server grants each role. Roles are named, described and removed here;
          what a role can do changes through a reviewed permission change.
        </Banner>
      ) : authority === 'server' ? (
        <Banner tone="warning" title="The server decides what each role can do">
          The roles could not be read from the server, so this table is the bundled seed and edits here do
          not change what anyone can do. Reload to try again.
        </Banner>
      ) : null}

      {!server ? (
        <Card>
          <MatrixTable label="What each role can do, by area" min={200 + ROLELIST.length * 130}>
            <thead>
              <tr>
                <Th className="min-w-44 max-[560px]:w-[40vw] max-[560px]:min-w-0">Area</Th>
                {ROLELIST.map((r) => (
                  <Th key={r.id} className="text-center min-w-30">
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
              {AREA_KEYS.map((area) => (
                <tr key={area}>
                  <td>{AREAS[area].label}</td>
                  {ROLELIST.map((r) => (
                    <td key={r.id} className="text-center text-13">
                      {cell(r.id, area)}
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
        <MatrixTable label="Which roles hold each permission" min={240 + ROLELIST.length * 110}>
          <thead>
            <tr>
              <Th className="min-w-60 max-[560px]:w-[40vw] max-[560px]:min-w-0">Permission</Th>
              {ROLELIST.map((r) => (
                <Th key={r.id} className="text-center min-w-25">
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
                    className={cx(r.p.includes(p.k) ? 'text-success-strong' : '', 'text-center')}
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

      <Card top={18}>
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
                    <span className="flex flex-wrap gap-1.5">
                      {[...list, ...cover].map((s) => {
                        const until = second[s.id]?.r === r.id ? second[s.id]?.until : undefined
                        const tag = second[s.id]?.r === r.id ? (until ? ` · second role until ${fmtDate(parseIso(until))}` : ' · second role') : ''
                        return (
                          <Btn key={s.id} variant="outline" size="sm" title={`Access for ${s.n}`} onClick={() => access(s.id)}>
                            {s.n}
                            {tag}
                          </Btn>
                        )
                      })}
                    </span>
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

      <Note top={12}>
        <b>Company admin</b> is the owner: it holds everything and cannot be edited or left empty, only renamed.
        <b> Staff</b> cannot be deleted. Every other role is edited area by area, and a person can hold one job role
        plus one second role, with an end date if it is cover.
      </Note>
    </>
  )
}
