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
    <span className={`inline-block w-4 text-center ${on ? 'text-success-text' : ''}`}>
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
      <Note top={10}>Plus self-service for everyone.</Note>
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
  const deptKeys = serverStaff ? depts.map((x) => x.n) : STAGES
  const change = (label: string) =>
    onEdit ? (
      <Btn variant="outline" size="sm" onClick={onEdit}>
        {label}
      </Btn>
    ) : undefined

  const held = role ? role.p : []

  return (
    <>
      <div className="mt-4 grid items-start gap-(--stack) min-[1081px]:grid-cols-2">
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
            {onRoles ? (
              <>
                From the role: change it under <LinkButton className="pointer-coarse:min-h-11 max-sm:min-h-11" onClick={onRoles}>Settings › Roles and access</LinkButton>.
              </>
            ) : (
              'From the role: a company admin changes it under Settings › Roles and access.'
            )}
          </Note>
        </Card>

        <Card padded>
          <Label>Departments</Label>
          <div className="mt-2.5">
            <List>
              {deptKeys.filter((d) => person.dep.includes(d)).map((d) => (
                <ListItem
                  key={d}
                  icon={<Mark on yes="in this department" no="not in it" />}
                  title={stageName(d)}
                  detail={ASSIGN_STAGES.includes(d) ? 'assigned automatically' : 'assigned by hand'}
                />
              ))}
            </List>
          </div>
          <Note top={10}>
            {(() => {
              const out = deptKeys.filter((d) => !person.dep.includes(d)).map(stageName)
              return out.length ? `Not in ${out.join(', ')}.` : 'In every department.'
            })()}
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
            detail={`${person.cap} stages a day`}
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
            icon={<span className={dis ? 'text-danger-text' : 'text-success-text'}>{dis ? '⚑' : '✓'}</span>}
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
          Disabling keeps their history; removing deletes the record.
          {onEdit ? null : ' Changing this record needs permission to manage staff.'}
        </Note>
      </Card>
      )}
    </>
  )
}
