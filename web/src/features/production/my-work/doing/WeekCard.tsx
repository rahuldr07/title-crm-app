import { ColumnChart } from '@/shared/ui/BarCharts'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Note } from '@/shared/ui/Layout'
import type { DayLoad } from '@/domain/orders/dayLoad'

export function WeekCard({ today, days }: { today: DayLoad; days: readonly { x: string; values: number[] }[] }) {
  return (
    <Card>
      <CardHead title="Orders received this week, finished so far" />
      <CardBody>
        <Note size="body" margin="0 0 12px">
          Today <b className={today.cap && today.done >= today.cap ? 'text-success-text' : undefined}>{today.done} of {today.cap}</b>{' '}
          {today.onDesk ? `finished · ${today.onDesk} still in your queue` : 'finished · queue clear'}
        </Note>
        <ColumnChart short label="Orders received this week, finished so far" series={[{ name: 'Finished', tone: 'accent' }]} groups={days} />
        <Note top={6}>{today.cap ? `Target ${today.cap} a day.` : 'No daily target is set.'}</Note>
      </CardBody>
    </Card>
  )
}
