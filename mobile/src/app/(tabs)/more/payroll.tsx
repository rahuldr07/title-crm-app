import { useState } from 'react'
import { View } from 'react-native'
import { usePayrollCost, usePayrollRuns } from '@/data/hooks'
import type { PayrollRun } from '@/data/types'
import { layout, space } from '@/theme'
import { day, inr } from '@/ui/format'
import { Card, EmptyState, Failed, Hero, KeyValue, ListRow, Loading, Pill, Screen, SectionHeader, Sheet, Stat, Text } from '@/ui/kit'

const monthOf = (m: string) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })

const STATUS: Record<string, [string, 'success' | 'warning' | 'neutral']> = {
  draft: ['Being prepared', 'warning'],
  approved: ['Approved', 'neutral'],
  published: ['Paid', 'success'],
}

const statusOf = (r: PayrollRun) => STATUS[r.status] ?? [r.status, 'neutral' as const]

export default function Payroll() {
  const q = usePayrollRuns()
  const runs = q.data ?? []
  const latest = runs[0]
  const cost = usePayrollCost(latest?.id)
  const [open, setOpen] = useState<PayrollRun | null>(null)
  const openCost = usePayrollCost(open?.id)
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !latest ? (
        <EmptyState icon="wallet-outline" title="No payroll yet" text="Payroll runs show here once the first month is started." />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          <Hero label={`${monthOf(latest.month)} · total cost`} value={cost.data ? inr(cost.data.total) : '…'} detail={latest.status === 'draft' ? 'Still being prepared. It goes out once it is approved.' : `Paid on ${day(latest.published_at ?? latest.created_at)}`} right={<Pill label={statusOf(latest)[0]} tone={statusOf(latest)[1]} dot />}>
            <View style={{ flexDirection: 'row', gap: space[4] }}>
              <Stat label="Take-home pay" value={cost.data ? inr(cost.data.net_pay) : '…'} />
              <Stat label="Payslips" value={latest.payslip_count ? String(latest.payslip_count) : 'Not yet'} detail={latest.payslip_count ? `${latest.documents_ready} ready to download` : undefined} />
            </View>
          </Hero>
          <SectionHeader label="Earlier months" count={runs.length - 1} />
          <Card flush>
            {runs.slice(1).map((r, i, a) => (
              <ListRow key={r.id} title={monthOf(r.month)} subtitle={`${r.payslip_count} payslips${r.published_at ? ` · paid ${day(r.published_at)}` : ''}`} trailing={<Pill label={statusOf(r)[0]} tone={statusOf(r)[1]} />} chevron onPress={() => setOpen(r)} last={i === a.length - 1} />
            ))}
          </Card>
          <Text v="footnote" tone="muted" style={{ marginTop: space[2] }}>
            Changing pay, approving a month and the bank file stay on the web, where there is room to check each line.
          </Text>
        </View>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? monthOf(open.month) : ''} subtitle={open ? statusOf(open)[0] : undefined}>
        <Card flush>
          <KeyValue label="Total cost" value={openCost.data ? inr(openCost.data.total) : '…'} />
          <KeyValue label="Take-home pay" value={openCost.data ? inr(openCost.data.net_pay) : '…'} />
          <KeyValue label="Payslips" value={String(open?.payslip_count ?? 0)} />
          <KeyValue label="Approved" value={open?.approved_at ? day(open.approved_at) : 'Not yet'} />
          <KeyValue label="Paid" value={open?.published_at ? day(open.published_at) : 'Not yet'} last />
        </Card>
      </Sheet>
    </Screen>
  )
}
