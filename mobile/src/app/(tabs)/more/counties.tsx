import { useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { useCounties } from '@/data/hooks'
import type { County, LinkHealth } from '@/data/types'
import { space, useTheme } from '@/theme'
import { ago } from '@/ui/format'
import { Card, EmptyState, Failed, FilterChip, ListRow, Loading, Note, Pill, Screen, SearchBar, SectionHeader, Sheet, StatusDot, Text } from '@/ui/kit'

const HEALTH: Record<LinkHealth, [string, 'success' | 'warning' | 'danger' | 'neutral']> = {
  ok: ['Working', 'success'],
  slow: ['Slow', 'warning'],
  moved: ['Moved', 'warning'],
  login_required: ['Needs login', 'warning'],
  broken: ['Down', 'danger'],
  unchecked: ['Not checked', 'neutral'],
}

const KIND: Record<string, string> = { recorder: 'Recorder', tax: 'Tax office', court: 'Court records' }

const worst = (c: County): 'success' | 'warning' | 'danger' | 'neutral' => {
  const tones = c.links.map((l) => HEALTH[l.last_status][1])
  return tones.includes('danger') ? 'danger' : tones.includes('warning') ? 'warning' : tones.includes('success') ? 'success' : 'neutral'
}

export default function Counties() {
  const { c } = useTheme()
  const q = useCounties()
  const { q: start } = useLocalSearchParams<{ q?: string }>()
  const [text, setText] = useState(start ?? '')
  const [issues, setIssues] = useState(false)
  const [open, setOpen] = useState<County | null>(null)
  const all = q.data ?? []
  const troubled = all.filter((x) => ['danger', 'warning'].includes(worst(x)))
  const shown = (issues ? troubled : all).filter((x) => !text.trim() || `${x.name} ${x.state} ${x.fips ?? ''}`.toLowerCase().includes(text.trim().toLowerCase()))
  const states = [...new Set(shown.map((x) => x.state))].sort()
  const dot = (t: ReturnType<typeof worst>) => (t === 'danger' ? c.danger : t === 'warning' ? c.warning : t === 'success' ? c.success : c.borderStrong)
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <SearchBar value={text} onChange={setText} placeholder="Search counties" />
      <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[3] }}>
        <FilterChip label="All" count={all.length} on={!issues} onPress={() => setIssues(false)} />
        <FilterChip label="Site problems" count={troubled.length} on={issues} onPress={() => setIssues(true)} icon="alert-circle-outline" />
      </View>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !shown.length ? (
        <EmptyState icon="map-outline" title="No counties" text={issues ? 'Every county site is working.' : 'Nothing matches this search.'} />
      ) : (
        states.map((st) => {
          const list = shown.filter((x) => x.state === st)
          return (
            <View key={st}>
              <SectionHeader label={st} count={list.length} />
              <Card flush>
                {list.map((x, i) => (
                  <ListRow
                    key={x.id}
                    title={`${x.name} County`}
                    subtitle={[x.index_start_year ? `Index from ${x.index_start_year}` : null, `${x.links.length} site${x.links.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                    leading={<StatusDot color={dot(worst(x))} size={10} />}
                    trailing={worst(x) === 'danger' ? <Pill label="Site down" tone="danger" /> : worst(x) === 'warning' ? <Pill label="Check" tone="warning" /> : undefined}
                    chevron
                    onPress={() => setOpen(x)}
                    last={i === list.length - 1}
                  />
                ))}
              </Card>
            </View>
          )
        })
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${open.name} County, ${open.state}` : ''} subtitle={open?.fips ? `FIPS ${open.fips}` : undefined}>
        {open?.notes ? <Note text={open.notes} /> : null}
        <Card flush>
          {open?.links.map((l, i, a) => (
            <ListRow
              key={l.id}
              title={KIND[l.kind] ?? l.kind}
              subtitle={l.last_checked_at ? `Checked ${ago(l.last_checked_at)}${l.last_ms ? ` · ${(l.last_ms / 1000).toFixed(1)}s` : ''}` : 'Not checked yet'}
              trailing={<Pill label={HEALTH[l.last_status][0]} tone={HEALTH[l.last_status][1]} dot />}
              chevron={!!l.url}
              onPress={l.url ? () => void Linking.openURL(l.url!) : undefined}
              last={i === a.length - 1}
            />
          ))}
        </Card>
        <Text v="footnote" tone="muted">
          Sites are checked every night. Tap one to open it.
        </Text>
      </Sheet>
    </Screen>
  )
}
