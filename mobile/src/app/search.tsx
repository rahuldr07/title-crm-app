import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { Keyboard, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { useSearch } from '@/data/hooks'
import type { SearchResult } from '@/data/types'
import { layout, radius, space, statusLabel, useTheme } from '@/theme'
import { due, inr } from '@/ui/format'
import { Avatar, Card, EmptyState, FilterChip, Icon, ListRow, Loading, RoundButton, SearchBar, SectionHeader, Text, type IconName } from '@/ui/kit'
import { searchHint } from '@/ui/search'
import { readKey, writeKey } from '@/ui/store'

type Group = 'orders' | 'people' | 'clients' | 'counties' | 'invoices'

const GROUPS: readonly (readonly [Group, string])[] = [
  ['orders', 'Orders'],
  ['people', 'People'],
  ['clients', 'Clients'],
  ['counties', 'Counties'],
  ['invoices', 'Invoices'],
]

const RECENT_KEY = 'recent-searches'
const MONTH = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' })

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function useRecent() {
  const [items, setItems] = useState<string[]>([])
  useEffect(() => {
    void readKey(RECENT_KEY).then((v) => {
      try {
        const parsed: unknown = v ? JSON.parse(v) : []
        if (Array.isArray(parsed)) setItems(parsed.filter((x): x is string => typeof x === 'string').slice(0, 6))
      } catch {
        setItems([])
      }
    })
  }, [])
  const save = (next: string[]) => {
    setItems(next)
    void writeKey(RECENT_KEY, next.length ? JSON.stringify(next) : null)
  }
  return {
    items,
    add: (q: string) => save([q, ...items.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 6)),
    clear: () => save([]),
  }
}

const count = (r: SearchResult | undefined, g: Group) => r?.[g]?.total ?? 0

export default function SearchScreen() {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const { has } = useSession()
  const [text, setText] = useState('')
  const [only, setOnly] = useState<Group | 'all'>('all')
  const q = useDebounced(text, 250)
  const res = useSearch(q)
  const recent = useRecent()
  const r = q.trim().length >= 2 ? res.data : undefined
  const shown = GROUPS.filter(([g]) => r?.[g] !== null && r?.[g] !== undefined)
  const total = shown.reduce((n, [g]) => n + count(r, g), 0)
  const show = (g: Group) => (only === 'all' || only === g) && count(r, g) > 0

  const open = (go: () => void) => {
    if (text.trim()) recent.add(text.trim())
    Keyboard.dismiss()
    go()
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingTop: insets.top + space[2], paddingHorizontal: layout.gutter, paddingBottom: space[3], flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <RoundButton icon="chevron-back" label="Back" onPress={() => router.back()} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <SearchBar value={text} onChange={setText} placeholder={searchHint(has)} autoFocus />
        </View>
      </View>
      {r && total ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: layout.gutter, gap: space[2], paddingBottom: space[3] }}>
          <FilterChip label="All" count={total} on={only === 'all'} onPress={() => setOnly('all')} />
          {shown
            .filter(([g]) => count(r, g) > 0)
            .map(([g, label]) => (
              <FilterChip key={g} label={label} count={count(r, g)} on={only === g} onPress={() => setOnly(only === g ? 'all' : g)} />
            ))}
        </ScrollView>
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingHorizontal: layout.gutter, paddingBottom: insets.bottom + space[8], gap: space[2] }}>
        {q.trim().length < 2 ? (
          <Start recent={recent.items} onPick={setText} onClear={recent.clear} />
        ) : res.isPending ? (
          <Loading />
        ) : res.error ? (
          <EmptyState icon="cloud-offline-outline" title="Search isn't working right now" text={res.error instanceof Error ? res.error.message : 'Try again in a moment.'} />
        ) : !total ? (
          <EmptyState icon="search-outline" title={`Nothing matches "${q.trim()}"`} text="Try an order number, a street, a client's name or a county." />
        ) : (
          <>
            {r?.corrected.length ? (
              <Text v="footnote" tone="muted" style={{ paddingHorizontal: space[1] }}>
                Showing results for {r.corrected.map((x) => x.read).join(' ')}
              </Text>
            ) : null}
            {show('orders') ? (
              <Section label="Orders" total={count(r, 'orders')}>
                {r!.orders!.hits.map((o, i, a) => {
                  const d = due(o)
                  return (
                    <ListRow
                      key={o.id}
                      title={o.number}
                      subtitle={`${o.street}, ${o.city} · ${o.client_name}`}
                      leading={<Tile icon="document-text-outline" />}
                      trailing={
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: '600' }}>
                            {d.text}
                          </Text>
                          <Text v="caption" tone="muted">
                            {o.standing === 'done' ? 'Sent' : statusLabel(o.status_code)}
                          </Text>
                        </View>
                      }
                      onPress={() => open(() => router.push(`/orders/${o.id}`))}
                      last={i === a.length - 1}
                    />
                  )
                })}
              </Section>
            ) : null}
            {show('people') ? (
              <Section label="People" total={count(r, 'people')}>
                {r!.people!.hits.map((p, i, a) => (
                  <ListRow key={p.id} title={p.name} subtitle={[p.departments.join(', '), p.on_leave_today ? 'On leave today' : null].filter(Boolean).join(' · ') || null} leading={<Avatar name={p.name} size={36} />} chevron onPress={() => open(() => router.push(`/people/${p.id}`))} last={i === a.length - 1} />
                ))}
              </Section>
            ) : null}
            {show('clients') ? (
              <Section label="Clients" total={count(r, 'clients')}>
                {r!.clients!.hits.map((cl, i, a) => (
                  <ListRow key={cl.id} title={cl.name} subtitle={cl.active ? cl.code : `${cl.code} · Not active`} leading={<Tile icon="business-outline" />} chevron onPress={() => open(() => router.push({ pathname: '/more/client', params: { id: cl.id } }))} last={i === a.length - 1} />
                ))}
              </Section>
            ) : null}
            {show('counties') ? (
              <Section label="Counties" total={count(r, 'counties')}>
                {r!.counties!.hits.map((co, i, a) => (
                  <ListRow key={co.id} title={`${co.name}, ${co.state}`} leading={<Tile icon="map-outline" />} chevron onPress={() => open(() => router.push({ pathname: '/more/counties', params: { q: co.name } }))} last={i === a.length - 1} />
                ))}
              </Section>
            ) : null}
            {show('invoices') ? (
              <Section label="Invoices" total={count(r, 'invoices')}>
                {r!.invoices!.hits.map((iv, i, a) => (
                  <ListRow
                    key={iv.id}
                    title={iv.number ?? 'Draft invoice'}
                    subtitle={[iv.client_name, iv.period_month ? MONTH.format(new Date(`${iv.period_month.slice(0, 7)}-01T00:00:00`)) : null].filter(Boolean).join(' · ')}
                    leading={<Tile icon="receipt-outline" />}
                    trailing={
                      <Text v="subhead" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        {inr(iv.total)}
                      </Text>
                    }
                    onPress={() => open(() => router.push('/more/billing'))}
                    last={i === a.length - 1}
                  />
                ))}
              </Section>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  )
}

function Section({ label, total, children }: { label: string; total: number; children: React.ReactNode }) {
  return (
    <View>
      <SectionHeader label={label} count={total} />
      <Card flush>{children}</Card>
    </View>
  )
}

function Tile({ icon }: { icon: IconName }) {
  const { c } = useTheme()
  return (
    <View style={{ width: 36, height: 36, borderRadius: radius.control, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={18} color={c.textSecondary} />
    </View>
  )
}

function Start({ recent, onPick, onClear }: { recent: string[]; onPick: (q: string) => void; onClear: () => void }) {
  const { c } = useTheme()
  const tries: [IconName, string, string][] = [
    ['document-text-outline', 'An order number', 'DLX-2026-0240'],
    ['home-outline', 'A street or city', 'Oak'],
    ['map-outline', 'A county', 'Harris'],
  ]
  return (
    <View style={{ gap: space[2] }}>
      {recent.length ? (
        <View>
          <SectionHeader label="Recent" action="Clear" onAction={onClear} />
          <Card flush>
            {recent.map((t, i) => (
              <ListRow key={t} title={t} compact leading={<Icon name="time-outline" size={18} color={c.textMuted} />} onPress={() => onPick(t)} last={i === recent.length - 1} />
            ))}
          </Card>
        </View>
      ) : null}
      <View>
        <SectionHeader label="Try searching for" />
        <Card flush>
          {tries.map(([icon, label, example], i) => (
            <ListRow key={label} title={label} subtitle={`Like "${example}"`} leading={<Tile icon={icon} />} onPress={() => onPick(example)} last={i === tries.length - 1} />
          ))}
        </Card>
      </View>
    </View>
  )
}
