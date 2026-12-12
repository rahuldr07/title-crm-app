import { View } from 'react-native'
import type { Invoice, InvoiceStatus } from '@/data/types'
import { day, usd } from './format'
import { Card, KeyValue, ListRow, Pill, Sheet, Text } from './kit'

export const INVOICE_STATUS: Record<InvoiceStatus, [string, 'success' | 'warning' | 'danger' | 'neutral']> = {
  draft: ['Draft', 'neutral'],
  issued: ['Sent', 'neutral'],
  partly_paid: ['Part paid', 'warning'],
  paid: ['Paid', 'success'],
  credited: ['Credited', 'neutral'],
  overdue: ['Overdue', 'danger'],
  void: ['Void', 'neutral'],
}

export function InvoiceRow({ inv, last, onPress, showClient = true }: { inv: Invoice; last?: boolean; onPress: () => void; showClient?: boolean }) {
  const [label, tone] = INVOICE_STATUS[inv.status]
  const owed = Number(inv.outstanding)
  return (
    <ListRow
      title={showClient ? inv.client_name : (inv.number ?? 'Draft invoice')}
      subtitle={[showClient ? (inv.number ?? 'Draft') : null, inv.issued_on ? day(inv.issued_on) : 'Not sent yet', `${inv.line_count} orders`].filter(Boolean).join(' · ')}
      trailing={
        <View style={{ alignItems: 'flex-end', gap: 4 }}>
          <Text v="subhead" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
            {usd(owed > 0 && inv.status !== 'draft' ? owed : inv.total)}
          </Text>
          <Pill label={label} tone={tone} />
        </View>
      }
      onPress={onPress}
      last={last}
    />
  )
}

export function InvoiceSheet({ inv, onClose }: { inv: Invoice | null; onClose: () => void }) {
  return (
    <Sheet open={!!inv} onClose={onClose} title={inv?.number ?? 'Draft invoice'} subtitle={inv?.client_name}>
      {inv ? (
        <Card flush>
          <KeyValue label="Status" value={INVOICE_STATUS[inv.status][0]} tone={inv.status === 'overdue' ? 'danger' : inv.status === 'paid' ? 'success' : undefined} />
          <KeyValue label="Billed" value={usd(inv.total)} />
          <KeyValue label="Paid" value={usd(inv.paid)} />
          {Number(inv.credited) ? <KeyValue label="Credited" value={usd(inv.credited)} /> : null}
          <KeyValue label="Still owed" value={usd(inv.outstanding)} tone={Number(inv.outstanding) && inv.status === 'overdue' ? 'danger' : undefined} />
          <KeyValue label="Sent" value={inv.issued_on ? day(inv.issued_on) : 'Not yet'} />
          <KeyValue label="Due" value={inv.due_on ? day(inv.due_on) : 'Not set'} />
          <KeyValue label="Orders" value={String(inv.line_count)} last={!inv.sent_to} />
          {inv.sent_to ? <KeyValue label="Sent to" value={inv.sent_to} last /> : null}
        </Card>
      ) : null}
    </Sheet>
  )
}
