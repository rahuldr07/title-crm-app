import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useNotBuilt } from '@/shared/hooks/useNotBuilt'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { StaffImport } from '@/shared/editors/StaffImport'
import { Avatar } from '@/shared/ui/Avatar'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Combobox } from '@/shared/ui/Combobox'
import { Select } from '@/shared/ui/Controls'
import { useVariant } from '@/shared/lib/appearance'
import { inBar } from '@/shared/ui/style'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Fault } from '@/shared/ui/Fault'
import { PageHead } from '@/shared/ui/PageHead'
import { RequireCap } from '@/shared/ui/RequireCap'
import { RowActions, type RowAction } from '@/shared/ui/RowActions'
import { useUi } from '@/shared/ui/UiProvider'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { log } from '@/shared/lib/log'
import { blockedBy } from '@/shared/lib/buttonProps'
import { now } from '@/shared/lib/clock'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit, staffRefusal } from '@/domain/auth/permissions'
import { useStageName } from '@/domain/company/naming'
import { useLedger } from '@/domain/attendance/timeclock'
import { useDayLoads } from '@/domain/orders/dayLoad'
import { findPerson, saveStaff, useStaff } from '@/domain/people/roster'
import { staffRefusal as serverRefusal, useStaffBook } from '@/domain/people/staffBook'
import { useStaffWrites, useStaffWritesPending } from '@/domain/people/useStaffServer'
import { lifecycleOf } from '@/domain/people/lifecycle'
import type { Person } from '@/data/types'
import { PEOPLE_VIEWS, SERVER_VIEWS, VIEW_NOTES, inPeopleView, peopleCsv, peopleRows, stateChip, viewOf, type PeopleRow } from './peopleRows'

const EMPTY = 'Nobody matches. Clear the filters, or add a person.'

function People() {
  const go = useGo()
  const navigate = useNavigate()
  const stageName = useStageName()
  const notBuilt = useNotBuilt()
  const { editStaff } = useStaffEditor()
  const { me } = useSession()
  const { openModal, closeModal, toast } = useUi()
  const staff = useStaff()
  const loads = useDayLoads(staff)
  const ledger = useLedger()
  const server = useStaffBook().server
  const writes = useStaffWrites()
  const pending = useStaffWritesPending()
  const [fault, refuse] = useRefusal()
  const { add, view: asked } = useSearch({ from: '/people' })
  const [dept, setDept] = useState('')
  const reference = useVariant() === 'reference'
  const [query, setQuery] = useState('')

  const rows = useMemo(() => peopleRows(staff, now(), loads, ledger), [staff, loads, ledger])
  const shownViews = PEOPLE_VIEWS.filter(([k]) => !server || SERVER_VIEWS.includes(k))
  const view = shownViews.some(([k]) => k === viewOf(asked)) ? viewOf(asked) : 'active'
  const setView = (next: string) => go({ to: '/people', search: next === 'active' ? {} : { view: next }, replace: true })
  const inDept = (r: PeopleRow) => !dept || r.dept.split(', ').includes(dept)
  const depts = [...new Set(staff.flatMap((p) => p.dep.map(stageName)))].sort()

  const adding = useRef(false)
  useEffect(() => {
    if (add !== 'staff' || adding.current) return
    adding.current = true
    navigate({ to: '/people', search: {}, replace: true })
      .then(() => editStaff())
      .catch((error: unknown) => log.error('Navigation failed', error))
      .finally(() => {
        adding.current = false
      })
  }, [add, navigate, editStaff])

  const exportList = () => {
    const out = downloadCSV(csvName('people'), peopleCsv(rows.filter((r) => inPeopleView(r, view) && inDept(r))))
    toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} people` })
  }

  const importPeople = () =>
    server
      ? openModal({
          title: 'Import people',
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
      : notBuilt('Importing people', 'a file picker and a column mapper', () => downloadCSV(csvName('people'), peopleCsv(rows)))

  const manage = server ? serverRefusal('manageStaff', 'Changing this record') : staffRefusal(me)

  const setActive = (p: Person, active: boolean) => {
    if (refuse(saveStaff(me, { ...p, active }, p.id).refused)) toast({ title: active ? 'Enabled' : 'Disabled', rec: p.n })
  }

  const actionsFor = (p: Person, r: PeopleRow): RowAction[] => [
    { label: 'Edit', refused: manage, onSelect: () => editStaff(p.id) },
    ...(server
      ? lifecycleOf(p) === 'active'
        ? []
        : [{ label: 'Enable', refused: manage ?? (pending ? 'Another change is still saving.' : null), onSelect: () => void writes.reactivate(p.id).then(({ error }) => refuse(error) && toast({ title: 'Back to active', rec: p.n })) }]
      : [r.disabled ? { label: 'Enable', refused: manage, onSelect: () => setActive(p, true) } : { label: 'Disable', refused: manage, danger: true, onSelect: () => setActive(p, false) }]),
  ]

  const table: DataRow[] = rows.flatMap((r) => {
    const p = findPerson(staff, r.id)
    if (!p || !inDept(r)) return []
    return [
      {
        id: r.id,
        k: PEOPLE_VIEWS.filter(([k]) => inPeopleView(r, k)).map(([k]) => k),
        onClick: () => go({ to: '/people/$personId', params: { personId: r.id } }),
        label: `Open ${r.name}’s record`,
        search: `${r.name} ${r.sub} ${r.dept}`,
        c: [
          {
            v: (
              <span className="flex min-w-0 items-center gap-3">
                <Avatar small name={r.name} state={r.state} />
                <b className="truncate">{r.name}</b>
              </span>
            ),
            sort: r.name,
            s: reference ? (r.sub ? <span className="block max-w-44 truncate">{r.sub}</span> : undefined) : r.sub || undefined,
          },
          { v: r.dept, ...(reference ? { chip: 'b' as const } : {}) },
          { v: r.role },
          { v: r.shift, small: true },
          { v: r.stateWord, chip: stateChip(r), s: r.load ? `${r.load} today` : undefined },
          { raw: <RowActions name={r.name} actions={actionsFor(p, r)} /> },
        ],
      },
    ]
  })

  const clash = staff.filter((s) => s.conflict && s.active !== false)

  return (
    <>
      <PageHead
        title="People"
        sub={reference ? 'Manage everyone in your organization. Open a person for their record, pay details and access.' : 'Everyone who signs in. Open a person for their record, pay details and access.'}
        actions={
          <Btn {...blockedBy(manage)} onClick={() => editStaff()}>
            {reference ? '＋ Add person' : 'Add a person'}
          </Btn>
        }
        more={[
          { label: 'Import people from a CSV file', refused: manage, onSelect: importPeople },
          { label: 'Export the list', onSelect: exportList },
          { label: 'Departments', onSelect: () => go({ to: '/settings/$section', params: { section: 'departments' } }) },
        ]}
      />
      <Fault text={fault} />
      {clash.length && !server ? (
        <Banner
          tone="warning"
          title={`${clash.length === 1 && clash[0] ? `${clash[0].n} sits` : `${clash.length} people sit`} in both Typing and ${stageName('Typing QC')}`}
          action={
            mayVisit(me, 'assign') ? (
              <Btn variant="outline" size="sm" onClick={() => go({ to: '/settings/$section', params: { section: 'assignment' } })}>
                Review rule
              </Btn>
            ) : undefined
          }
        >
          Assignment blocks it per order.
        </Banner>
      ) : null}
      <DataTable fill
        mobile="cards"
        noun="people"
        min={reference ? 820 : 900}
        search="Search name, email or department"
        query={query}
        onQuery={setQuery}
        pills={shownViews.map(([key, label]) => {
          const count = rows.filter((r) => inDept(r) && inPeopleView(r, key)).length
          return { key, label: !reference && key === 'active' ? 'Active' : label, count, ...(key === 'all' ? { chip: true } : { detail: VIEW_NOTES[key] }), ...(key === 'active' ? { meaning: 'ok' as const } : key === 'away' && count ? { meaning: 'warn' as const } : {}) }
        })}
        tiles
        reset="Reset filters"
        activePill={view}
        homePill="active"
        onPill={setView}
        facets={depts.length > 1 && !reference ? <Combobox facet label="Department" options={depts.map((d) => [d, d] as const)} value={dept} onChange={setDept} /> : depts.length > 1 ? <Select label="Filter by department" className={inBar} options={[['', 'All departments'] as const, ...depts.map((d) => [d, d] as const)]} value={dept} onChange={setDept} /> : undefined}
        parts={dept ? [`in ${dept}`] : []}
        onClear={dept ? () => setDept('') : undefined}
        cols={[
          { l: reference ? 'Person' : 'Name', w: reference ? 190 : 260, f: 1.4, card: 'primary' },
          { l: 'Department', w: reference ? 120 : 160, card: 'secondary' },
          { l: 'Role', w: reference ? 80 : 140, hideBelow: 'md', card: 'hide' },
          { l: 'Shift (IST)', w: reference ? 160 : 200, hideBelow: 'lg', card: 'hide' },
          { l: 'Today', w: reference ? 130 : 160, card: 'secondary' },
          { l: reference ? 'Actions' : '', w: reference ? 72 : 64, f: 0, sort: false, pin: 'end' },
        ]}
        rows={table}
        emptyText={EMPTY}
      />
    </>
  )
}

export default function PeoplePage() {
  return (
    <RequireCap cap="people">
      <People />
    </RequireCap>
  )
}
