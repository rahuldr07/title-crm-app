import { useStageName } from '@/domain/company/naming'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { AVAIL } from '@/data/people'
import { ASSIGN_STAGES, STAGES } from '@/data/org'
import type { Perm, Person, Role } from '@/data/types'
import { fmtDate, labelOf, parseIso } from '@/shared/lib/format'
import { roleName } from '@/domain/auth/permissions'
import { COMPANY_TODAY, UNENFORCED_SCOPE, areaAccess, heldRoles } from '@/domain/auth/areaAccess'
import { companyStore } from '@/domain/company/companyStore'
import { useStoreSlice } from '@/shared/lib/store'
import { Inline, Note } from '@/shared/ui/Layout'
import { useDepartments } from '@/domain/company/departments'
import { PersonLifecycle } from './PersonLifecycle'
import { useStaffBook } from '@/domain/people/staffBook'

function Mark({ on, yes, no }: { on?: boolean; yes?: string; no?: string }) {
  return (
    <span className={`inline-block w-4 text-center ${on ? 'text-success-strong' : ''}`}>
      <span aria-hidden="true">{on ? '✓' : '·'}</span>
      {yes && no ? <span className="sr-only">{on ? yes : no}</span> : null}
    </span>
  )
}

function SeedAccess({ person }: { person: Person }) {
  useStoreSlice(companyStore, (c) => c.second)
  const rows = areaAccess(person)
  const { second } = heldRoles(person)
  return (
    <>
      <Note top={8}>
        {second
          ? `Second role: ${second.n}${second.until ? `, until ${fmtDate(parseIso(second.until))}` : ', with no end date'}.`
          : 'No second role.'}
      </Note>
      <div className="mt-2.5">
        {rows.length ? (
          <List>
            {rows.map((x) => (
              <ListItem
                key={x.area}
                icon={<Mark on yes="held" no="not held" />}
                title={x.label}
                detail={`${x.text}${x.wide ? ` (${COMPANY_TODAY})` : ''} · from ${x.from.join(' and ')}`}
              />
            ))}
          </List>
        ) : (
          <Note>Only self-service.</Note>
        )}
      </div>
      {rows.some((x) => x.wide) ? <Note top={10}>{UNENFORCED_SCOPE}</Note> : null}
      <Note top={10}>Everyone also has self-service: their own profile, punch, requests and payslips.</Note>
    </>
  )
}

export function PersonAccessTab({
  person,
  role,
  perms,
  dis,
  onEdit,
  onRoles,
}: {
  person: Person
  role: Role | undefined
  perms: Perm[]
  dis: boolean
  onEdit: (() => void) | undefined
  onRoles: (() => void) | undefined
}) {
  const stageName = useStageName()
  const serverStaff = useStaffBook().server
  const depts = useDepartments()
  const change = (label: string) =>
    onEdit ? (
      <Btn variant="outline" size="sm" onClick={onEdit}>
        {label}
      </Btn>
    ) : undefined

  const held = role ? role.p : []

  return (
    <>
      <div className="mt-4 grid items-start gap-5 min-[1081px]:grid-cols-2">
        <Card padded>
          <Label>Role</Label>
          <Inline gap={10} className="mt-2 mb-1 mx-0">
            <Chip kind={person.r === 'admin' ? 'b' : person.r === 'staff' ? 'n' : 'r'}>
              {roleName(person.r)}
            </Chip>
            <span className="text-13">
              {role ? role.desc : 'role no longer exists'}
            </span>
          </Inline>
          {serverStaff ? (
            <div className="mt-2.5">
              <List>
                {perms.map((x) => {
                  const has = held.includes(x.k)
                  return (
                    <ListItem
                      key={x.k}
                      icon={<Mark on={has} yes="held" no="not held" />}
                      title={x.n}
                      detail={x.never ? 'nobody holds this' : undefined}
                    />
                  )
                })}
              </List>
            </div>
          ) : (
            <SeedAccess person={person} />
          )}
          <Note top={12}>
            These come from the roles, not from the person.{' '}
            {onRoles ? (
              <>
                Change them under{' '}
                <LinkButton onClick={onRoles}>Company → Roles</LinkButton>{' '}
                and everyone holding the role moves with it.
              </>
            ) : (
              'A company admin changes them under Company → Roles, and everyone holding the role moves with it.'
            )}
          </Note>
        </Card>

        <Card padded>
          <Label>Departments: what they can be assigned</Label>
          <div className="mt-2.5">
            <List>
              {(serverStaff ? depts.map((x) => x.n) : STAGES).map((d) => {
                const inIt = person.dep.includes(d)
                return (
                  <ListItem
                    key={d}
                    icon={<Mark on={inIt} yes="in this department" no="not in it" />}
                    title={stageName(d)}
                    detail={
                      inIt
                        ? ASSIGN_STAGES.includes(d)
                          ? 'eligible for automatic assignment'
                          : 'assigned by hand when needed'
                        : 'not eligible'
                    }
                  />
                )
              })}
            </List>
          </div>
          <Note top={10}>
            Department decides what work can reach them; the role decides what they can see and do.
          </Note>
        </Card>
      </div>

      {serverStaff ? (
        <PersonLifecycle person={person} />
      ) : (
      <Card padded top={16}>
        <Label>Account</Label>
        <List>
          <ListItem
            icon={<Mark />}
            title="Daily target"
            detail={`${person.cap} stages. The engine stops offering work at this number.`}
            right={change('Change')}
          />
          <ListItem
            icon={<Mark />}
            title="Availability"
            detail={`${labelOf(AVAIL, person.avail)[0]}${
              person.avail !== 'ok' ? ', so the engine skips them entirely' : ''
            }`}
            right={change('Change')}
          />
          <ListItem
            icon={<span className={dis ? 'text-destructive-strong' : 'text-success-strong'}>{dis ? '⚑' : '✓'}</span>}
            title={dis ? 'Disabled' : 'Active'}
            detail={
              dis
                ? 'Takes no new work. History is kept.'
                : 'Counted in capacity and eligible for assignment.'
            }
            right={change(dis ? 'Re-enable' : 'Disable')}
          />
        </List>
        <Note top={12}>
          Disabling keeps every rating and every hour they worked. Removing a person from the staff
          form takes the record away, so disable them unless the record should never have existed.
          {onEdit ? null : ' Changing this record needs permission to manage staff.'}
        </Note>
      </Card>
      )}
    </>
  )
}
