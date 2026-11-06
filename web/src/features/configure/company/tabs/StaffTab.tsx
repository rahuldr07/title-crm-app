import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { SecHead } from '@/shared/ui/PageHead'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { useStaff } from '@/domain/people/roster'
import { AVAIL } from '@/data/people'
import { roleName } from '@/domain/auth/permissions'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { labelOf } from '@/shared/lib/format'
import { availOn } from '@/domain/leave/leave'
import { now } from '@/shared/lib/clock'
import { loadOf, useDayLoads } from '@/domain/orders/dayLoad'
import { Note } from '@/shared/ui/Layout'
import { Field } from '@/shared/ui/Form'
import { Checkbox } from '@/shared/ui/Controls'
import { StaffImport } from '@/shared/editors/StaffImport'
import { useStaffBook } from '@/domain/people/staffBook'
import { useUi } from '@/shared/ui/UiProvider'
import { statusText } from '@/domain/people/staff.map'

export function StaffTab({ tenantName, onOpenRoles }: { tenantName: string; onOpenRoles: () => void }) {
  const navigate = useGo()
  const stageName = useStageName()
  const notBuilt = useNotBuilt()
  const { editStaff } = useStaffEditor()
  const STAFF = useStaff()
  const loads = useDayLoads(STAFF)
  const [showOff, setShowOff] = useState(false)
  const server = useStaffBook().server
  const { openModal, closeModal, toast } = useUi()

  const list = STAFF.filter((s) => showOff || s.active !== false)
  const off = STAFF.filter((s) => s.active === false).length
  const clash = STAFF.filter((s) => s.conflict && s.active !== false)

  const exportStaff = () =>
    downloadCSV(csvName('staff'), [
      ['Name', 'Email', 'Departments', 'Role', 'Today', 'Target', 'Availability', 'Active'],
      ...list.map((s) => [
        s.n,
        s.e ?? '',
        s.dep.map(stageName).join(' / '),
        roleName(s.r),
        loadOf(loads, s.id),
        s.cap,
        labelOf(AVAIL, availOn(s, now()))[0],
        s.active === false ? 'no' : 'yes',
      ]),
    ])

  const bulkImport = () =>
    server
      ? openModal({
          title: 'Import staff',
          body: (
            <StaffImport
              onCancel={closeModal}
              onDone={(m) => {
                closeModal()
                toast(m)
              }}
            />
          ),
        })
      : notBuilt('Bulk import', 'a file picker and a column mapper', exportStaff)

  const rows: DataRow[] = list.map((s) => ({
    id: s.id,
    onClick: () => navigate({ to: '/staff/$personId', params: { personId: s.id } }),
    label: `Open ${s.n}’s record`,
    search: `${s.n} ${s.e ?? ''} ${s.dep.map(stageName).join(' ')}`,
    c: [
      {
        v: s.n,
        s: [s.e, s.active === false ? 'disabled' : s.conflict ? 'in a stage and its own QC' : '']
          .filter(Boolean)
          .join(' · '),
        sort: s.n,
      },
      { v: s.dep.map(stageName).join(', ') || '—' },
      { v: roleName(s.r), chip: s.r === 'admin' ? 'b' : s.r === 'staff' ? 'n' : 'r' },
      { v: s.cap ? `${loadOf(loads, s.id)} / ${s.cap}` : '—', mono: true },
      {
        v: server ? statusText(s) : s.active === false ? 'Disabled' : labelOf(AVAIL, availOn(s, now()))[0],
        chip: s.active === false || s.srv?.status === 'on_notice' ? (s.srv?.status === 'on_notice' ? 'r' : 'n') : server ? 'v' : labelOf(AVAIL, availOn(s, now()))[1],
      },
      {
        raw: (
          <Btn
            variant="outline"
            size="sm"
            aria-label={`Edit ${s.n}`}
            onClick={(e) => {
              e.stopPropagation()
              editStaff(s.id)
            }}
          >
            Edit
          </Btn>
        ),
      },
    ],
  }))

  return (
    <>
      <SecHead
        sub={`${list.length} ${showOff ? 'total' : 'active'} in ${tenantName}${
          off && !showOff ? ` · ${off} disabled` : ''
        }.`}
        actions={
          <>
            <Field
              layout="wrap"
              className="flex min-h-6 items-center gap-2 text-13"
              label={<>{' '}{server ? 'Show people who left' : 'Show disabled'}</>}
            >
              <Checkbox field checked={showOff} onChange={(e) => setShowOff(e.target.checked)} />
            </Field>
            <Btn variant="outline" className="max-[639px]:hidden" onClick={onOpenRoles}>
              Roles
            </Btn>
            <Btn variant="outline" className="max-[639px]:hidden" onClick={bulkImport}>
              Bulk import
            </Btn>
            <Btn onClick={() => editStaff()}>＋ Add staff</Btn>
          </>
        }
      />

      {clash.length ? (
        <Banner
          tone="warning"
          title={`${
            clash.length === 1 && clash[0] ? `${clash[0].n} sits` : `${clash.length} people sit`
          } in both Typing and ${stageName('Typing QC')}`}
          action={
            <Btn variant="outline" size="sm" onClick={() => navigate({ to: '/reports' })}>
              Review rule
            </Btn>
          }
        >
          They can be assigned to type an order and to QC that same typing. Assignment blocks it per
          order, but it is worth deciding whether the pairing should exist at all.
        </Banner>
      ) : null}

      <DataTable
        noun="people"
        total={list.length}
        min={800}
        mobile="cards"
        more={[
          { label: 'Roles', onSelect: onOpenRoles },
          { label: 'Bulk import', onSelect: bulkImport },
        ]}
        search="Search name, email or department"
        cols={[
          { l: 'Name', w: 240, f: 1.4, card: 'primary' },
          { l: 'Departments', w: 200, f: 1.2, card: 'secondary' },
          { l: 'Role', w: 110, f: 0, card: 'secondary' },
          { l: 'Load / target', w: 120, f: 0, card: 'secondary' },
          { l: 'Today', w: 150, f: 0, card: 'secondary' },
          { l: '', w: 80, pin: 'end' },
        ]}
        rows={rows}
        emptyText="Nobody matches that."
      />

      <Note top={12}>
        Load / target is today’s load against the daily maximum. Adding or disabling someone re-runs the
        day, so capacity and assignment follow immediately.
      </Note>
    </>
  )
}
