import { useStageName } from '@/domain/company/naming'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { RowActions, moveActions } from '@/shared/ui/RowActions'
import { Card } from '@/shared/ui/Card'
import { RequireCap } from '@/shared/ui/RequireCap'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { DeptForm, useDeptRemoval } from '@/features/configure/company/forms/DeptForm'
import { ServerDeptForm, useServerDeptRemoval } from '@/features/configure/company/forms/ServerDeptForm'
import { useStaffBook } from '@/domain/people/staffBook'
import { useStaff } from '@/domain/people/roster'
import { moveDept, useDepartments } from '@/domain/company/departments'
import { useLiveWork } from '@/domain/orders/liveWork'
import { useServerCapacity } from '@/domain/assignment/useAssignmentServer'
import { stageLabel } from '@/domain/orders/stageLabel'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { DataTable } from '@/shared/ui/DataTable'
import { useSession } from '@/domain/auth/SessionProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { isAvailable, presenceOf, teamOf } from '@/domain/attendance/presence'
import { now } from '@/shared/lib/clock'

function Departments() {
  const { me } = useSession()
  const go = useGo()
  const [fault, refuse] = useRefusal()
  const { openModal, closeModal, closeAll, toast } = useUi()
  const depts = useDepartments()
  const server = useStaffBook().server
  const stageName = useStageName()
  const STAFF = useStaff()
  const { dwork } = useLiveWork()
  const capacity = useServerCapacity().data

  const DeptFormFor = server ? ServerDeptForm : DeptForm

  const editDept = (id?: string) =>
    openModal({
      title: id ? `Edit ${stageName(depts.find((d) => d.id === id)?.n ?? '')}` : 'Add a department',
      body: (
        <DeptFormFor
          id={id}
          onCancel={closeModal}
          onDone={(m) => { closeModal(); toast(m) }}
          onRemove={(x) => confirmRemove(x)}
        />
      ),
    })

  const removeServer = useServerDeptRemoval()
  const removeLocal = useDeptRemoval()
  const confirmRemove = (id: string) =>
    (server ? removeServer : removeLocal)(id, (m) => {
      closeAll()
      toast(m)
    })

  const auto = depts.filter((d) => d.auto)

  const head = (name: string) => {
    const people = teamOf(STAFF).filter((s) => s.dep.includes(name))
    const rows = (capacity?.people ?? []).filter((r) => r.departments.some((c) => stageLabel(c) === name))
    return {
      n: people.length,
      avail: server ? rows.filter((r) => r.available).length : people.filter((s) => isAvailable(presenceOf(s, now(), null))).length,
      load: server ? rows.reduce((n, r) => n + r.load, 0) : (dwork[name]?.tot ?? 0),
    }
  }

  const thin = auto.filter((d) => head(d.n).n <= 1)

  const exportDepts = () =>
    downloadCSV(csvName('departments'), [
      ['Department', 'What it does', 'In the pipeline', 'People', 'Available', "Today's work"],
      ...depts.map((d) => {
        const h = head(d.n)
        return [
          stageName(d.n),
          d.desc ?? '',
          d.auto ? `Step ${auto.indexOf(d) + 1}` : 'On demand',
          h.n,
          h.avail,
          h.load,
        ]
      }),
    ])

  return (
    <SettingsSection
      title={`${depts.length} department${depts.length === 1 ? '' : 's'}`}
      actions={
        <>
          <Btn
            variant="outline"
            size="sm"
            onClick={() => {
              const out = exportDepts()
              toast({ title: 'File saved', rec: out.name, text: `${out.rows.length - 1} departments` })
            }}
          >
            Export
          </Btn>
          <Btn size="sm" onClick={() => editDept()}>
            ＋ Add department
          </Btn>
        </>
      }
    >
      <Fault text={fault} />
      <Card>
        <DataTable
          frame={false}
          features={{ menu: false }}
          noun="departments"
          min={940}
          mobile="cards"
          cols={[
            { l: 'Department', w: 170, f: 0, sort: false, card: 'primary' },
            { l: 'What it does', sort: false },
            { l: 'In the pipeline', w: 130, f: 0, sort: false },
            { l: 'People', w: 110, f: 0, sort: false, card: 'secondary' },
            { l: 'Available', w: 110, f: 0, sort: false, card: 'secondary' },
            { l: 'Today’s work', w: 120, f: 0, sort: false, card: 'secondary' },
            { l: '', w: 64, f: 0 },
          ]}
          rows={depts.map((d, i) => {
            const h = head(d.n)
            return {
              id: d.id,
              c: [
                { v: <b>{stageName(d.n)}</b>, s: d.pair ? `checks ${stageName(d.pair)}` : undefined },
                { raw: <div className="text-13">{d.desc || '—'}</div> },
                d.auto ? { v: `Step ${auto.indexOf(d) + 1}`, chip: 'b' as const } : { v: 'On demand', chip: 'n' as const },
                {
                  v: <span className={h.n === 0 ? 'text-danger-text' : h.n === 1 ? 'text-warning-text' : undefined}>{h.n}</span>,
                  mono: true,
                  s: h.n <= 1 ? (h.n ? 'single point' : 'nobody') : undefined,
                  bad: !h.n,
                },
                { v: <span className={h.avail === 0 ? 'text-danger-text' : undefined}>{h.avail}</span>, mono: true },
                { v: h.load || '—', mono: true },
                {
                  raw: (
                    <RowActions
                      name={stageName(d.n)}
                      actions={[
                        ...(server ? [] : moveActions(stageName(d.n), i, depts.length, (dir) => refuse(moveDept(me, d.id, dir)))),
                        { label: 'Edit', onSelect: () => editDept(d.id) },
                      ]}
                    />
                  ),
                },
              ],
            }
          })}
          emptyText="No departments yet, so orders have no stages to move through. Add one with ＋ Add department."
        />
      </Card>

      {thin.length ? (
        <Banner
          tone="warning"
          title="Some departments rest on one person"
          action={
            <Btn variant="outline" size="sm" onClick={() => go({ to: '/people' })}>
              People
            </Btn>
          }
        >
          {thin.map((d) => stageName(d.n)).join(', ')}. If they are away, that stage stops.
        </Banner>
      ) : null}
    </SettingsSection>
  )
}

export default function DepartmentsSection() {
  return (
    <RequireCap cap="people">
      <Departments />
    </RequireCap>
  )
}
