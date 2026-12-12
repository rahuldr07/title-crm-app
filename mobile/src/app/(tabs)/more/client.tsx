import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { useClients, useGlance, useInvoices } from '@/data/hooks'
import type { Invoice } from '@/data/types'
import { layout, space } from '@/theme'
import { usd } from '@/ui/format'
import { Avatar, Button, Card, EmptyState, Failed, KeyValue, Kpi, Loading, Pill, Screen, SectionHeader, Text } from '@/ui/kit'
import { InvoiceRow, InvoiceSheet } from '@/ui/money'

export default function ClientDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const list = useClients()
  const g = useGlance(id)
  const inv = useInvoices(undefined, id)
  const [open, setOpen] = useState<Invoice | null>(null)
  const client = list.data?.find((x) => x.id === id)
  if (list.isPending) return <Loading />
  if (list.error) return <Failed error={list.error} onRetry={() => void list.refetch()} />
  if (!client) return <EmptyState icon="briefcase-outline" title="Client not found" text="This client may have been removed." />
  const glance = g.data
  return (
    <Screen refreshing={g.isRefetching} onRefresh={() => void Promise.all([g.refetch(), inv.refetch()])}>
      <Stack.Screen options={{ title: client.code }} />
      <Card hero style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        <Avatar name={client.name} size={64} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text v="title">{client.name}</Text>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Pill label={client.active ? 'Active' : 'Inactive'} tone={client.active ? 'success' : 'neutral'} dot />
            <Pill label={`Pays in ${client.payment_terms_days} days`} tone="neutral" />
          </View>
        </View>
      </Card>
      {client.billing_email || client.phone ? (
        <View style={{ flexDirection: 'row', gap: space[2], marginTop: layout.cardGap }}>
          {client.phone ? <Button label="Call" icon="call-outline" variant="secondary" size="md" style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${client.phone}`)} /> : null}
          {client.billing_email ? <Button label="Email" icon="mail-outline" variant="secondary" size="md" style={{ flex: 1 }} onPress={() => void Linking.openURL(`mailto:${client.billing_email}`)} /> : null}
        </View>
      ) : null}
      <SectionHeader label="Money" />
      {g.isPending ? (
        <Loading />
      ) : glance ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.cardGap }}>
          <Kpi label="Owed" value={usd(glance.owed)} detail={Number(glance.overdue) ? `${usd(glance.overdue)} overdue` : 'Nothing overdue'} tone={Number(glance.overdue) ? 'danger' : 'success'} />
          <Kpi label="Not billed yet" value={usd(glance.unbilled_amount)} detail={`${glance.unbilled_orders} orders`} />
          <Kpi label="Billed so far" value={usd(glance.billed)} detail={`${glance.invoices} invoices`} />
          <Kpi label="Orders ever" value={glance.lifetime_orders.toLocaleString('en-IN')} detail={client.invoices_every_order ? 'Billed each order' : 'Billed monthly'} />
        </View>
      ) : null}
      <SectionHeader label="Invoices" count={inv.data?.total} />
      {inv.data?.rows.length ? (
        <Card flush>
          {inv.data.rows.map((x, i, a) => (
            <InvoiceRow key={x.id} inv={x} showClient={false} last={i === a.length - 1} onPress={() => setOpen(x)} />
          ))}
        </Card>
      ) : (
        <Card>
          <Text v="subhead" tone="muted">
            No invoices yet.
          </Text>
        </Card>
      )}
      <SectionHeader label="Details" />
      <Card flush>
        <KeyValue label="Code" value={client.code} />
        <KeyValue label="Billing email" value={client.billing_email ?? 'Not set'} tone={client.billing_email ? undefined : 'muted'} />
        <KeyValue label="Phone" value={client.phone ?? 'Not set'} tone={client.phone ? undefined : 'muted'} />
        <KeyValue label="Time zone" value={client.timezone.replace('_', ' ')} />
        <KeyValue label="Rush orders" value={client.rush_minimum_hours ? `At least ${client.rush_minimum_hours} hours` : 'Standard'} last={!client.deal_value} />
        {client.deal_value ? <KeyValue label="Deal value" value={usd(client.deal_value)} last /> : null}
      </Card>
      <InvoiceSheet inv={open} onClose={() => setOpen(null)} />
    </Screen>
  )
}
