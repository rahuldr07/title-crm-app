import { router } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { useClients, useInvoices } from '@/data/hooks'
import { space } from '@/theme'
import { usd } from '@/ui/format'
import { Avatar, Card, EmptyState, Failed, FilterChip, ListRow, Loading, Pill, Screen, SearchBar, Text } from '@/ui/kit'

export default function Clients() {
  const q = useClients()
  const inv = useInvoices()
  const [text, setText] = useState('')
  const [inactive, setInactive] = useState(false)
  const all = q.data ?? []
  const owed = new Map<string, number>()
  for (const i of inv.data?.rows ?? []) owed.set(i.client_id, (owed.get(i.client_id) ?? 0) + Number(i.outstanding))
  const shown = all.filter((x) => x.active !== inactive && (!text.trim() || `${x.name} ${x.code}`.toLowerCase().includes(text.trim().toLowerCase())))
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <SearchBar value={text} onChange={setText} placeholder="Search clients" />
      <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[3], marginBottom: space[4] }}>
        <FilterChip label="Active" count={all.filter((x) => x.active).length} on={!inactive} onPress={() => setInactive(false)} />
        <FilterChip label="Inactive" count={all.filter((x) => !x.active).length} on={inactive} onPress={() => setInactive(true)} />
      </View>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !shown.length ? (
        <EmptyState icon="briefcase-outline" title="No clients" text="Nothing matches this search." />
      ) : (
        <Card flush>
          {shown.map((x, i) => {
            const due = owed.get(x.id) ?? 0
            return (
              <ListRow
                key={x.id}
                title={x.name}
                subtitle={`${x.code} · Pays in ${x.payment_terms_days} days${x.invoices_every_order ? ' · Bills each order' : ''}`}
                leading={<Avatar name={x.name} size={40} />}
                trailing={
                  !x.active ? (
                    <Pill label="Inactive" tone="neutral" />
                  ) : due > 0 ? (
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text v="subhead" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        {usd(due)}
                      </Text>
                      <Text v="caption" tone="muted" style={{ fontWeight: '400' }}>
                        owed
                      </Text>
                    </View>
                  ) : undefined
                }
                chevron
                onPress={() => router.push({ pathname: '/more/client', params: { id: x.id } })}
                last={i === shown.length - 1}
              />
            )
          })}
        </Card>
      )}
    </Screen>
  )
}
