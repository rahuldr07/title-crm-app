import { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { useSignIns } from '@/data/hooks'
import type { SecurityEvent } from '@/data/types'
import { space, useTheme } from '@/theme'
import { clock, day } from '@/ui/format'
import { Avatar, Card, EmptyState, Failed, FilterChip, Loading, Screen, SearchBar, SectionHeader, Text } from '@/ui/kit'

type Filter = 'all' | 'in' | 'out'

const IN = new Set(['session.issued'])
const OUT = new Set(['session.revoked', 'sessions.revoked_all'])

export default function SignInActivity() {
  const { c } = useTheme()
  const q = useSignIns()
  const [filter, setFilter] = useState<Filter>('all')
  const [text, setText] = useState('')
  const events = (q.data ?? []).filter((e) => (filter === 'in' ? IN.has(e.kind) : filter === 'out' ? OUT.has(e.kind) : IN.has(e.kind) || OUT.has(e.kind)) && (!text.trim() || `${e.account_name ?? ''} ${e.account_email ?? ''}`.toLowerCase().includes(text.trim().toLowerCase())))
  const groups = new Map<string, SecurityEvent[]>()
  for (const e of events.slice(0, 200)) {
    const k = new Date(e.at).toDateString()
    groups.set(k, [...(groups.get(k) ?? []), e])
  }
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <SearchBar value={text} onChange={setText} placeholder="Search by name or email" />
      <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[3], marginBottom: space[2] }}>
        <FilterChip label="All" on={filter === 'all'} onPress={() => setFilter('all')} />
        <FilterChip label="Signed in" on={filter === 'in'} onPress={() => setFilter('in')} icon="log-in-outline" />
        <FilterChip label="Signed out" on={filter === 'out'} onPress={() => setFilter('out')} icon="log-out-outline" />
      </View>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !events.length ? (
        <EmptyState icon="shield-checkmark-outline" title="No sign-ins" text="Nothing matches this search." />
      ) : (
        [...groups.entries()].map(([k, list]) => (
          <View key={k}>
            <SectionHeader label={day(list[0]!.at)} count={list.length} />
            <Card flush>
              {list.map((e, i, a) => (
                <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: space[4] }}>
                  <Avatar name={e.account_name ?? e.account_email ?? '?'} size={36} presence={IN.has(e.kind) ? c.success : c.borderStrong} />
                  <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 12, paddingRight: space[4], borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text v="body" style={{ fontWeight: '500' }} numberOfLines={1}>
                      {e.account_name ?? e.account_email}
                    </Text>
                    <Text v="footnote" tone="muted" numberOfLines={1}>
                      {[e.device, e.ip_address].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text v="subhead" style={{ fontVariant: ['tabular-nums'] }}>
                      {clock(e.at)}
                    </Text>
                    <Text v="footnote" tone="muted">
                      {IN.has(e.kind) ? 'In' : 'Out'}
                    </Text>
                  </View>
                  </View>
                </View>
              ))}
            </Card>
          </View>
        ))
      )}
    </Screen>
  )
}
