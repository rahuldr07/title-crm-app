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
import { AREA_KEYS } from '@/domain/auth/grants'
import { roleGrants } from '@/domain/auth/permissions'
import { COMPANY_TODAY, UNENFORCED_SCOPE, areaCell, cellText } from '@/domain/auth/areaAccess'
import { companyStore } from '@/domain/company/companyStore'
import { useStoreSlice } from '@/shared/lib/store'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { ServerRoleForm, useServerRoleRemoval } from '@/shared/editors/ServerRoleForm'
import { useStaffBook } from '@/domain/people/staffBook'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { Note } from '@/shared/ui/Layout'
import { CellButton, MatrixTable, Th } from '@/shared/ui/MatrixTable'
import { cx } from '@/shared/ui/style'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { ShowAll } from '@/shared/ui/ShowAll'
import type { Person } from '@/data/types'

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

export function RolesTab({ tenantName }: { tenantName: string }) {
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
        : [['Area', ...ROLELIST.map((r) => r.n)], ...AREA_KEYS.map((a) => [AREAS[a].label, ...ROLELIST.map((r) => cellText(cells[r.id]?.[a] ?? null))])]),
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
            <Btn
              variant="outline"
              onClick={() => {
                const out = exportRoles()
                toast({ title: 'File saved', rec: out.name, text: `${server ? `${PERMS.length} permissions` : `${AREA_KEYS.length} areas`}, ${ROLELIST.length} roles` })
              }}
            >
              Export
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

      {!server && anyWide ? (
        <Banner tone="info" title="Department scope works company-wide for now" margin="0 0 16px">
          {UNENFORCED_SCOPE} A cell marked “{COMPANY_TODAY}” is one of them: a role with Orders at department sees every order.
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
                  {ROLELIST.map((r) => {
                    const c = cells[r.id]?.[area]
                    return (
                      <td key={r.id} className="text-center text-13">
                        {c ? c.text : '—'}
                        {c?.wide ? <span className="block text-xs">{COMPANY_TODAY}</span> : null}
                      </td>
                    )
                  })}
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

      <Note top={12}>
        <b>Company admin</b> is the owner: it holds everything and cannot be edited or left empty, only renamed.
        <b> Staff</b> cannot be deleted. Every other role is edited area by area, and a person can hold one job role
        plus one second role, with an end date if it is cover.
      </Note>
    </>
  )
}
