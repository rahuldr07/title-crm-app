import { router } from 'expo-router'
import { useState } from 'react'
import { ScrollView, View } from 'react-native'
import { useAgeing, useGlance, useInvoices } from '@/data/hooks'
import type { Invoice, InvoiceStatus } from '@/data/types'
import { layout, space, useTheme } from '@/theme'
import { usd } from '@/ui/format'
import { Card, EmptyState, Failed, FilterChip, Hero, Kpi, Legend, ListRow, Loading, Screen, SectionHeader, Segments, Text } from '@/ui/kit'
import { InvoiceRow, InvoiceSheet } from '@/ui/money'

const FILTERS: [InvoiceStatus | 'all', string][] = [
  ['all', 'All'],
  ['overdue', 'Overdue'],
  ['issued', 'Sent'],
  ['partly_paid', 'Part paid'],
  ['paid', 'Paid'],
  ['draft', 'Drafts'],
]

export default function Billing() {
  const { c } = useTheme()
  const g = useGlance()
  const a = useAgeing()
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all')
  const inv = useInvoices(status === 'all' ? undefined : status)
  const [open, setOpen] = useState<Invoice | null>(null)
  const t = a.data?.totals
  const buckets = t
    ? [
        { label: 'Not due', value: Number(t.not_yet_due), color: c.success },
        { label: '1–30 days', value: Number(t.days_1_30), color: c.warning },
        { label: '31–60 days', value: Number(t.days_31_60), color: c.accent },
        { label: '60+ days', value: Number(t.days_61_90) + Number(t.over_90), color: c.danger },
      ]
    : []
  const refresh = () => void Promise.all([g.refetch(), a.refetch(), inv.refetch()])
  return (
    <Screen refreshing={g.isRefetching} onRefresh={refresh}>
      {g.isPending ? (
        <Loading />
      ) : g.error ? (
        <Failed error={g.error} onRetry={refresh} />
      ) : g.data ? (
        <View style={{ gap: layout.cardGap }}>
          <Hero label="Owed to you" value={usd(g.data.owed)} detail={Number(g.data.overdue) ? `${usd(g.data.overdue)} is overdue on ${g.data.overdue_invoices} invoice${g.data.overdue_invoices === 1 ? '' : 's'}` : 'Nothing is overdue'}>
            {buckets.length ? (
              <View style={{ gap: space[3] }}>
                <Segments parts={buckets} height={10} />
                <Legend items={buckets.map((b) => ({ ...b, value: usd(b.value) }))} />
              </View>
            ) : null}
          </Hero>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.cardGap }}>
            <Kpi label="Ready to bill" value={usd(g.data.unbilled_amount)} detail={`${g.data.unbilled_orders} orders, ${g.data.clients_to_bill} clients`} tone="warning" />
            <Kpi label="Collected" value={usd(g.data.paid)} detail={`of ${usd(g.data.billed)} billed`} tone="success" />
          </View>
        </View>
      ) : null}
      {a.data?.rows.length ? (
        <>
          <SectionHeader label="Who owes" count={a.data.rows.length} />
          <Card flush>
            {[...a.data.rows]
              .sort((x, y) => Number(y.total) - Number(x.total))
              .map((r, i, list) => {
                const late = Number(r.days_31_60) + Number(r.days_61_90) + Number(r.over_90)
                return (
                  <ListRow
                    key={r.client_id}
                    title={r.client_name}
                    subtitle={late ? `${usd(late)} more than 30 days late` : `${r.invoices} invoice${r.invoices === 1 ? '' : 's'} open`}
                    trailing={
                      <Text v="subhead" tone={late ? 'danger' : undefined} style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        {usd(r.total)}
                      </Text>
                    }
                    chevron
                    onPress={() => router.push({ pathname: '/more/client', params: { id: r.client_id } })}
                    last={i === list.length - 1}
                  />
                )
              })}
          </Card>
        </>
      ) : null}
      <SectionHeader label="Invoices" count={inv.data?.total} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -layout.gutter, marginBottom: space[3] }} contentContainerStyle={{ gap: space[2], paddingHorizontal: layout.gutter }}>
        {FILTERS.map(([k, label]) => (
          <FilterChip key={k} label={label} count={k === 'all' ? inv.data?.counts.all : inv.data?.counts[k]} on={status === k} onPress={() => setStatus(k)} />
        ))}
      </ScrollView>
      {inv.isPending ? (
        <Loading />
      ) : inv.error ? (
        <Failed error={inv.error} onRetry={() => void inv.refetch()} />
      ) : !inv.data?.rows.length ? (
        <EmptyState icon="receipt-outline" title="No invoices" text="None match this filter." />
      ) : (
        <Card flush>
          {inv.data.rows.map((x, i, list) => (
            <InvoiceRow key={x.id} inv={x} last={i === list.length - 1} onPress={() => setOpen(x)} />
          ))}
        </Card>
      )}
      <InvoiceSheet inv={open} onClose={() => setOpen(null)} />
    </Screen>
  )
}
