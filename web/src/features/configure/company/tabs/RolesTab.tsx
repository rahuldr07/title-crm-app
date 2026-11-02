import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { useSession } from '@/domain/auth/SessionProvider'
import { Card, CardHead } from '@/shared/ui/Card'
import { Rows } from '@/shared/ui/DetailList'
import { SecHead } from '@/shared/ui/PageHead'
import { useUi } from '@/shared/ui/UiProvider'
import { useRoles, usePerms } from '@/domain/auth/roles'
import { useStaff } from '@/domain/people/roster'
import { RoleForm, RoleDelete } from '@/shared/editors/RoleForm'
import { ServerRoleForm, ServerRoleDelete } from '@/shared/editors/ServerRoleForm'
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
  const { openModal, closeModal, toast } = useUi()
  const { authority } = useSession()
  const ROLELIST = useRoles()
  const PERMS = usePerms()
  const STAFF = useStaff()
  const staffBook = useStaffBook()
  const server = staffBook.server && !staffBook.unread.includes('roles') && staffBook.caps.viewRoles
  const holders = (id: string) => STAFF.filter((s) => s.r === id && s.active !== false)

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
      title:
        view.at === 'confirm'
          ? `Remove “${named ?? ''}”?`
          : view.at === 'edit'
            ? named
              ? `Edit “${named}”`
              : 'Add a permission'
            : 'Permissions',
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
          <RoleForm
            id={id}
            isAdmin={isAdmin}
            onCancel={closeModal}
            onManagePerms={() => managePerms()}
            onRemove={(x) => confirmRemove(x)}
            onDone={(m) => { closeModal(); toast(m) }}
          />
        )
      ),
    })

  const confirmRemove = (id: string) =>
    openModal({
      title: `Remove ${ROLELIST.find((r) => r.id === id)?.n ?? ''}?`,
      body: (
        server ? (
          <ServerRoleDelete id={id} onCancel={() => editRole(id)} onDone={(m) => { closeModal(); toast(m) }} />
        ) : (
          <RoleDelete
            id={id}
            onCancel={() => editRole(id)}
            onDone={(m) => { closeModal(); toast(m) }}
          />
        )
      ),
    })

  return (
    <>
      <SecHead
        sub={`What each role can do, and who holds it. ${ROLELIST.length} roles in ${tenantName}.`}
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
                toast(`${out.name} — ${PERMS.length} permissions, ${ROLELIST.length} roles`)
              }}
            >
              Export
            </Btn>
            <Btn variant="outline" onClick={onOpenStaff}>
              Staff
            </Btn>
            <Btn onClick={() => editRole()}>＋ Add role</Btn>
          </>
        }
      />
      {authority === 'server' && server ? (
        <Banner kind="b" title="The server decides what each role can do">
          The table shows what the server grants each role. Roles are named, described and removed here;
          what a role can do changes through a reviewed permission change.
        </Banner>
      ) : authority === 'server' ? (
        <Banner kind="r" title="The server decides what each role can do">
          The roles could not be read from the server, so this table is the bundled seed and edits here do
          not change what anyone can do. Reload to try again.
        </Banner>
      ) : null}

      <Card>
        <div className="tsc">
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
                      className="sd gr font-normal normal-case tracking-[0] text-eyebrow"
                    >
                      {holders(r.id).length}
                    </div>
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PERMS.map((p) => (
                <tr key={p.k} style={p.never ? { background: 'var(--flag)' } : undefined}>
                  <td>
                    {p.n}
                    {p.never ? (
                      <div className="sd gr text-label">
                        No role can hold this. A blocking rule is not configurable away.
                      </div>
                    ) : p.sys ? null : (
                      <div className="sd gr text-label">
                        Added here — a label, not yet wired to anything
                      </div>
                    )}
                  </td>
                  {ROLELIST.map((r) => (
                    <td
                      key={r.id}
                      className={cx(r.p.includes(p.k) ? 'ok' : 'gr', 'text-center')}
                    >
                      {r.p.includes(p.k) ? '✓' : '·'}
                    </td>
                  ))}
                </tr>
              ))}
              <tr>
                <td className="gr text-label">
                  —
                </td>
                {ROLELIST.map((r) => (
                  <td key={r.id} className="text-center">
                    <Btn variant="outline" size="sm" onClick={() => editRole(r.id)}>
                      Edit
                    </Btn>
                    {r.lock ? (
                      <div className="sd gr text-eyebrow mt-1">
                        cannot be deleted
                      </div>
                    ) : null}
                  </td>
                ))}
              </tr>
            </tbody>
          </MatrixTable>
        </div>
      </Card>

      <Card top={18}>
        <CardHead title="Who holds each role" />
        <Rows bare>
          {ROLELIST.map((r) => {
            const list = holders(r.id)
            return (
              <div className="rw" key={r.id}>
                <span className="br">{list.length}</span>
                <span>
                  <b>{r.n}</b>
                  <div className="sd">{r.desc}</div>
                  {list.length ? (
                    <div className="sd mt-1">
                      {list.map((s) => s.n).join(', ')}
                    </div>
                  ) : (
                    <div className="sd gr">nobody holds this role</div>
                  )}
                </span>
                <span>
                  <Btn variant="outline" size="sm" onClick={() => editRole(r.id)}>
                    Edit
                  </Btn>
                </span>
              </div>
            )
          })}
        </Rows>
      </Card>

      <Note top={12}>
        <b>Staff</b> and <b>Company admin</b> can be renamed and adjusted like any other role, but
        not deleted — every workspace needs a floor and a ceiling. Add as many roles in between as
        you need, and you can create one without leaving the staff form.
      </Note>
    </>
  )
}
