import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn, LinkButton } from '@/shared/ui/Button'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { useStaff } from '@/domain/people/roster'
import { csvName, downloadCSV } from '@/shared/lib/csv'
import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { addDays } from '@/shared/lib/ist'
import { istToday, useDays } from '@/domain/attendance/useAttendanceServer'
import { minutesText, monthRange, monthTotals } from '@/domain/attendance/attendance.map'
import { FilterBar } from '@/shared/ui/FilterBar'

export function MonthPanel() {
  const { toast } = useUi()
  const go = useGo()
  const staff = useStaff()
  const [anchor, setAnchor] = useState(istToday)
  const { first, last, label } = monthRange(anchor)
  const upTo = last > istToday() ? istToday() : last
  const days = useDays(first, upTo, true)
  const names = new Map(staff.map((p) => [p.id, p.n]))

  if (days.isPending) return <Note>Loading {label}.</Note>
  if (days.isError) {
    return (
      <Banner tone="danger" title="The month could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  const totals = monthTotals(days.data)
  const rows: DataRow[] = [...totals].map(([id, x]) => ({
    id,
    c: [
      {
        raw: (
          <LinkButton label={`${names.get(id) ?? 'A teammate'}’s stats`} onClick={() => go({ to: '/people/$personId', params: { personId: id }, search: { tab: 'Time' } })}>
            {names.get(id) ?? 'A teammate'}
          </LinkButton>
        ),
        sort: names.get(id) ?? 'A teammate',
      },
      { v: x.present, mono: true },
      { v: x.home || '—', mono: true, sort: x.home },
      { v: x.late, mono: true, tone: x.late ? 'warn' : undefined },
      { v: x.absent, mono: true, tone: x.absent ? 'bad' : undefined },
      { v: x.missing, mono: true, tone: x.missing ? 'warn' : undefined },
      { v: minutesText(x.worked), mono: true },
      { v: x.overtime ? minutesText(x.overtime) : '—', mono: true },
    ],
  }))

  const exportMonth = () => {
    const out = downloadCSV(csvName(`attendance-${first.slice(0, 7)}`), [
      ['Employee', 'Days present', 'Days at home', 'Days late', 'Days absent', 'Missing punches', 'Worked', 'Overtime'],
      ...[...totals].map(([id, x]) => [names.get(id) ?? '', x.present, x.home, x.late, x.absent, x.missing, minutesText(x.worked), minutesText(x.overtime)]),
    ])
    toast({ title: 'Export ready', rec: out.name, text: `${out.rows.length - 1} people` })
  }

  return (
    <>
      <FilterBar facets={<>
        <Btn variant="outline" size="sm" onClick={() => setAnchor(addDays(first, -1))}>
          ← Earlier
        </Btn>
        <b>{label}</b>
        <Btn variant="outline" size="sm" disabled={last >= istToday()} why="You are already looking at the latest month." onClick={() => setAnchor(addDays(last, 1))}>
          Later →
        </Btn>
        <Btn variant="outline" size="sm" onClick={exportMonth}>
          Export
        </Btn>
      </>} />
      <Kpis>
        <Kpi title="Days at home" value={[...totals.values()].reduce((a, x) => a + x.home, 0)} detail="worked from home" />
      </Kpis>
      <DataTable
        mobile="cards"
        noun="people"
        min={870}
        cols={[{ l: 'Who' }, { l: 'Present', w: 90, f: 0 }, { l: 'At home', w: 90, f: 0 }, { l: 'Late', w: 80, f: 0 }, { l: 'Absent', w: 90, f: 0 }, { l: 'Missing', w: 90, f: 0 }, { l: 'Worked', w: 110, f: 0 }, { l: 'Overtime', w: 110, f: 0 }]}
        rows={rows}
        emptyText="Nobody has a rostered day in this month yet."
      />
      <Note top={12}>
        Counted by the server in India time from punches and the roster. Rest days and holidays are not counted as absent. A day with only one punch shows as a missing punch until a correction is approved.
      </Note>
    </>
  )
}
