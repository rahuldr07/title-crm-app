import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { PEOPLE_LABEL, roleKind } from '@/auth/access'
import { useSession } from '@/auth/session'
import { space } from '@/theme'
import { Card, EmptyState, Failed, FilterChip, Loading, Screen, SearchBar, SectionHeader } from '@/ui/kit'
import { countPresence, PersonRow, useRoster, type PresenceKey } from '@/ui/people'

type Filter = 'all' | 'in' | 'late' | 'notIn' | 'away'

const MATCH: Record<Filter, PresenceKey[]> = {
  all: [],
  in: ['in', 'late', 'home'],
  late: ['late'],
  notIn: ['notIn'],
  away: ['leave', 'absent', 'off'],
}

export default function People() {
  const { has } = useSession()
  const r = useRoster()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [dep, setDep] = useState<string | null>(null)
  const n = countPresence(r.rows)
  const shown = r.rows.filter(
    (row) =>
      (filter === 'all' || MATCH[filter].includes(row.presence.key)) &&
      (!dep || row.person.department_ids.includes(dep)) &&
      (!q.trim() || `${row.person.full_name} ${row.role} ${row.person.employee_code ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())),
  )
  const chips: [Filter, string, number][] = [
    ['all', 'Everyone', r.rows.length],
    ['in', 'In now', n.in],
    ['late', 'Late', n.late],
    ['notIn', 'Not in yet', n.notIn],
    ['away', 'Away', n.away + n.off],
  ]
  return (
    <Screen title={PEOPLE_LABEL[roleKind(has)]} subtitle={r.pending ? undefined : `${r.rows.length} people · ${n.in} in today`} refreshing={r.refreshing} onRefresh={r.refetch}>
      <SearchBar value={q} onChange={setQ} placeholder="Search by name, role or code" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space[3], flexGrow: 0 }} contentContainerStyle={{ gap: space[2] }}>
        {chips.map(([k, label, count]) => (
          <FilterChip key={k} label={label} count={count} on={filter === k} onPress={() => setFilter(k)} />
        ))}
      </ScrollView>
      {r.departments.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space[2], flexGrow: 0 }} contentContainerStyle={{ gap: space[2] }}>
          <FilterChip label="All teams" on={!dep} onPress={() => setDep(null)} icon="layers-outline" />
          {r.departments.map((d) => (
            <FilterChip key={d.id} label={d.name} on={dep === d.id} onPress={() => setDep(dep === d.id ? null : d.id)} />
          ))}
        </ScrollView>
      ) : null}
      {r.pending ? (
        <Loading />
      ) : r.error ? (
        <Failed error={r.error} onRetry={r.refetch} />
      ) : !shown.length ? (
        <EmptyState icon="people-outline" title="Nobody matches" text="Try another filter or search." />
      ) : (
        <View>
          <SectionHeader label={filter === 'all' ? 'Everyone' : chips.find((c) => c[0] === filter)?.[1] ?? ''} count={shown.length} />
          <Card flush>
            {shown.map((row, i, a) => (
              <PersonRow key={row.person.id} row={row} onPress={() => router.push(`/people/${row.person.id}`)} last={i === a.length - 1} />
            ))}
          </Card>
        </View>
      )}
    </Screen>
  )
}
