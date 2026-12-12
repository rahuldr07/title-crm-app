import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { lastDays, useDays, useStaff } from '@/data/hooks'
import type { Day } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { hm } from '@/ui/format'
import { Avatar, Bars, Card, EmptyState, Failed, FilterChip, Kpi, ListRow, Loading, Pill, Screen, SectionHeader, Segmented, Text } from '@/ui/kit'

type Span = '7' | '30'
type Sort = 'hours' | 'late' | 'missing'

const WORKED = new Set<Day['status']>(['present', 'in_progress', 'missing_punch'])

export default function TeamTime() {
  const { c } = useTheme()
  const [span, setSpan] = useState<Span>('7')
  const [sort, setSort] = useState<Sort>('hours')
  const range = lastDays(Number(span))
  const staff = useStaff()
  const days = useDays(range)
  const list = days.data ?? []
  const people = (staff.data ?? []).filter((p) => p.employment_status !== 'left')
  const rows = people.map((p) => {
    const mine = list.filter((d) => d.staff_member_id === p.id)
    return {
      p,
      worked: mine.reduce((n, d) => n + d.worked_minutes, 0),
      daysIn: mine.filter((d) => WORKED.has(d.status)).length,
      late: mine.filter((d) => d.late_minutes > 0).length,
      lateMins: mine.reduce((n, d) => n + d.late_minutes, 0),
      overtime: mine.reduce((n, d) => n + d.overtime_minutes, 0),
      missing: mine.filter((d) => d.status === 'missing_punch' || d.missing).length,
      absent: mine.filter((d) => d.status === 'absent').length,
    }
  })
  const sorted = [...rows].sort((a, b) => (sort === 'late' ? b.late - a.late || b.lateMins - a.lateMins : sort === 'missing' ? b.missing - a.missing : b.worked - a.worked))
  const total = rows.reduce((n, r) => n + r.worked, 0)
  const late = rows.reduce((n, r) => n + r.late, 0)
  const missing = rows.reduce((n, r) => n + r.missing, 0)
  const overtime = rows.reduce((n, r) => n + r.overtime, 0)
  const byDay = new Map<string, number>()
  for (const d of list) byDay.set(d.work_on, (byDay.get(d.work_on) ?? 0) + (WORKED.has(d.status) ? 1 : 0))
  const daysShown = [...byDay.keys()].sort().slice(-7)
  const refresh = () => void Promise.all([staff.refetch(), days.refetch()])
  return (
    <Screen refreshing={days.isRefetching} onRefresh={refresh}>
      <Segmented
        options={[
          ['7', 'Last 7 days'],
          ['30', 'Last 30 days'],
        ]}
        value={span}
        onChange={setSpan}
      />
      {staff.isPending || days.isPending ? (
        <Loading />
      ) : staff.error || days.error ? (
        <Failed error={staff.error ?? days.error} onRetry={refresh} />
      ) : !rows.length ? (
        <EmptyState icon="time-outline" title="No one to show" text="People show here once they are added." />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.cardGap, marginTop: space[4] }}>
            <Kpi label="Hours worked" value={hm(total).replace(/ 00m$/, 'h')} detail={`${rows.length} people`} />
            <Kpi label="Late arrivals" value={String(late)} detail={late ? `${rows.filter((r) => r.late).length} people` : 'Everyone on time'} tone={late ? 'warning' : 'success'} />
            <Kpi label="Missed punches" value={String(missing)} detail={missing ? 'Needs a correction' : 'All punches in'} tone={missing ? 'danger' : 'success'} />
            <Kpi label="Overtime" value={hm(overtime)} detail="Claimed or not" />
          </View>
          {daysShown.length ? (
            <Card style={{ gap: space[3], marginTop: layout.cardGap }}>
              <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
                People in each day
              </Text>
              <Bars data={daysShown.map((d) => ({ label: new Date(`${d}T00:00:00`).toLocaleDateString([], { weekday: 'narrow' }), value: byDay.get(d) ?? 0, tone: c.accent }))} max={rows.length} height={80} />
            </Card>
          ) : null}
          <SectionHeader label="Each person" count={rows.length} />
          <View style={{ flexDirection: 'row', gap: space[2], marginBottom: space[3] }}>
            <FilterChip label="Most hours" on={sort === 'hours'} onPress={() => setSort('hours')} />
            <FilterChip label="Most late" on={sort === 'late'} onPress={() => setSort('late')} />
            <FilterChip label="Missed punches" on={sort === 'missing'} onPress={() => setSort('missing')} />
          </View>
          <Card flush>
            {sorted.map((r, i) => (
              <ListRow
                key={r.p.id}
                title={r.p.full_name}
                subtitle={[`${r.daysIn} days in`, r.late ? `late ${r.late}×` : null, r.absent ? `absent ${r.absent}` : null].filter(Boolean).join(' · ')}
                leading={<Avatar name={r.p.full_name} size={40} />}
                trailing={
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text v="subhead" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                      {hm(r.worked)}
                    </Text>
                    {r.missing ? <Pill label={`${r.missing} missed`} tone="danger" /> : r.overtime ? <Pill label={`+${hm(r.overtime)}`} tone="success" /> : null}
                  </View>
                }
                chevron
                onPress={() => router.push(`/people/${r.p.id}`)}
                last={i === sorted.length - 1}
              />
            ))}
          </Card>
        </>
      )}
    </Screen>
  )
}
