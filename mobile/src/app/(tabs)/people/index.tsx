import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { PEOPLE_LABEL, roleKind } from '@/auth/access'
import { useSession } from '@/auth/session'
import { space, useTheme } from '@/theme'
import { Card, EmptyState, Failed, FilterChip, Icon, ListRow, Loading, Screen, SearchBar, SectionHeader, Sheet } from '@/ui/kit'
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
  const [teams, setTeams] = useState(false)
  const { c } = useTheme()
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
    <Screen title={PEOPLE_LABEL[roleKind(has)]} icon="people-outline" subtitle={r.pending ? undefined : `${n.in + n.left} in · ${n.late} late · ${n.notIn} not in yet`} refreshing={r.refreshing} onRefresh={r.refetch}>
      <SearchBar value={q} onChange={setQ} placeholder="Search by name, role or code" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: space[3], marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ gap: space[2], paddingHorizontal: 20, paddingVertical: 4 }}>
        {chips.map(([k, label, count]) => (
          <FilterChip key={k} label={label} count={count} on={filter === k} onPress={() => setFilter(k)} />
        ))}
      </ScrollView>
      <Sheet open={teams} onClose={() => setTeams(false)} title="Team">
        <Card flush>
          {[{ id: null as string | null, name: 'All teams' }, ...r.departments].map((d, i, a) => (
            <ListRow
              key={d.id ?? 'all'}
              title={d.name}
              trailing={dep === d.id ? <Icon name="checkmark" size={20} color={c.text} /> : null}
              onPress={() => {
                setDep(d.id)
                setTeams(false)
              }}
              last={i === a.length - 1}
            />
          ))}
        </Card>
      </Sheet>
      {r.pending ? (
        <Loading />
      ) : r.error ? (
        <Failed error={r.error} onRetry={r.refetch} />
      ) : !shown.length ? (
        <EmptyState icon="people-outline" title="Nobody matches" text="Try another filter or search." />
      ) : (
        <View>
          <SectionHeader
            label={`${dep ? (r.departments.find((d) => d.id === dep)?.name ?? 'Team') : 'All teams'}${filter === 'all' ? '' : ` · ${chips.find((x) => x[0] === filter)?.[1] ?? ''}`}`}
            count={shown.length}
            action={r.departments.length ? 'Team' : undefined}
            onAction={() => setTeams(true)}
          />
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
