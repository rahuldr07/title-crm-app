import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { REPORTS } from '@/data/business'
import { dateKey, lastDays, useReport } from '@/data/hooks'
import type { Range, Report, ReportKind } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { day, usd } from '@/ui/format'
import { Bars, Card, EmptyState, Failed, FilterChip, Loading, Screen, SectionHeader, Segmented, Text } from '@/ui/kit'
import { useNow } from '@/ui/now'

type Span = 'week' | 'month' | 'last'

type Cell = Report['rows'][number][number]

function cell(v: Cell, kind: Report['columns'][number]['kind']): string {
  if (v === null || v === undefined) return '–'
  const n = Number(v)
  if (kind === 'text') return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? day(String(v)) : String(v)
  if (Number.isNaN(n)) return String(v)
  if (kind === 'money') return usd(n)
  if (kind === 'hours') return `${n.toFixed(1)}h`
  if (kind === 'score') return n.toFixed(1)
  if (kind === 'bps') return `${(n / 100).toFixed(1)}%`
  return n.toLocaleString('en-US')
}

function rangeFor(span: Span, now: number): Range {
  if (span === 'week') return lastDays(7)
  const d = new Date(now)
  if (span === 'month') return { first: dateKey(new Date(d.getFullYear(), d.getMonth(), 1)), last: dateKey(d) }
  return { first: dateKey(new Date(d.getFullYear(), d.getMonth() - 1, 1)), last: dateKey(new Date(d.getFullYear(), d.getMonth(), 0)) }
}

export default function Reports() {
  const { c } = useTheme()
  const now = useNow()
  const [kind, setKind] = useState<ReportKind>('received_delivered')
  const [span, setSpan] = useState<Span>('week')
  const range = rangeFor(span, now)
  const q = useReport(kind, range)
  const r = q.data
  const meta = REPORTS.find((x) => x.kind === kind)!
  const numeric = r ? r.columns.findIndex((col, i) => i > 0 && col.kind !== 'text') : -1
  const chart = r && numeric > 0 ? r.rows.slice(-14).map((row) => ({ label: r.group === 'day' ? new Date(`${String(row[0])}T00:00:00`).toLocaleDateString([], { weekday: 'narrow' }) : String(row[0]).slice(0, 3), value: Number(row[numeric]) || 0, tone: c.accent })) : []
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -layout.gutter }} contentContainerStyle={{ gap: space[2], paddingHorizontal: layout.gutter }}>
        {REPORTS.map((x) => (
          <FilterChip key={x.kind} label={x.label} on={kind === x.kind} onPress={() => setKind(x.kind)} />
        ))}
      </ScrollView>
      <View style={{ marginTop: space[3] }}>
        <Segmented
          options={[
            ['week', 'Last 7 days'],
            ['month', 'This month'],
            ['last', 'Last month'],
          ]}
          value={span}
          onChange={setSpan}
        />
      </View>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !r?.rows.length ? (
        <EmptyState icon="bar-chart-outline" title="Nothing in this range" text="Try a longer range." />
      ) : (
        <>
          {chart.length > 1 ? (
            <Card style={{ gap: space[3], marginTop: space[4] }}>
              <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
                {r.columns[numeric]!.label} by {r.group === 'staff' ? 'person' : r.group}
              </Text>
              <Bars data={chart} height={96} />
            </Card>
          ) : null}
          <SectionHeader label={meta.label} count={r.rows.length} />
          <Card flush>
            <View style={{ flexDirection: 'row', paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
              {r.columns.map((col, i) => (
                <Text key={col.key} v="caption" tone="muted" style={{ flex: i === 0 ? 2 : 1, textAlign: i === 0 ? 'left' : 'right' }} numberOfLines={1}>
                  {col.label}
                </Text>
              ))}
            </View>
            {[...r.rows, ...(r.totals ? [r.totals] : [])].map((row, n, all) => {
              const total = !!r.totals && n === all.length - 1
              return (
                <View key={n} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46, paddingHorizontal: space[4], borderBottomWidth: n === all.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, backgroundColor: total ? c.surfaceMuted : 'transparent' }}>
                  {r.columns.map((col, i) => (
                    <Text key={col.key} v="subhead" style={{ flex: i === 0 ? 2 : 1, textAlign: i === 0 ? 'left' : 'right', fontWeight: i === 0 || total ? '500' : '400', fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                      {cell(row[i] ?? null, col.kind)}
                    </Text>
                  ))}
                </View>
              )
            })}
          </Card>
          <Text v="footnote" tone="muted" style={{ marginTop: space[3] }}>
            {day(r.since)} to {day(r.until)}. Downloads to Excel stay on the web.
          </Text>
        </>
      )}
    </Screen>
  )
}
