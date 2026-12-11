import { View } from 'react-native'
import { usePayslips } from '@/data/hooks'
import { space } from '@/theme'
import { inr } from '@/ui/format'
import { Card, EmptyState, Failed, Loading, Screen, Text } from '@/ui/kit'

const month = (m: string) => new Date(`${m.slice(0, 7)}-01T00:00:00`).toLocaleDateString([], { month: 'long', year: 'numeric' })

export default function Pay() {
  const q = usePayslips()
  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {q.isPending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : !q.data?.length ? (
        <EmptyState icon="card-outline" title="No payslips yet" text="Your payslips show here once payroll publishes them." />
      ) : (
        q.data.map((p, i) => (
          <Card key={p.payslip_id} tinted={i === 0} style={{ gap: space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
              <Text v="headline" style={{ flex: 1 }}>
                {month(p.month)}
              </Text>
              <Text v="title" style={{ fontVariant: ['tabular-nums'] }}>
                {inr(p.net)}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: space[6] }}>
              <Text v="footnote" tone="muted">
                Gross {inr(p.gross)}
              </Text>
              <Text v="footnote" tone="muted">
                Deductions {inr(p.deductions)}
              </Text>
            </View>
          </Card>
        ))
      )}
    </Screen>
  )
}
