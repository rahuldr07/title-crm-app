import { Banner } from '@/shared/ui/Banner'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { List, ListItem } from '@/shared/ui/List'
import { QC_FIX, type QcEntry } from '@/data/quality'
import { Note } from '@/shared/ui/Layout'

export function HabitCards({
  habits,
  below,
  recent,
  older,
  checked,
  rangeLabel,
}: {
  habits: [reason: string, count: number][]
  below: QcEntry[]
  recent: QcEntry[]
  older: QcEntry[]
  checked: number
  rangeLabel: string
}) {
  return (
    <Card id="mfHabits" top={16}>
      <CardHead title="What to improve" />
      <CardBody>
        <Note margin={0}>
          {habits.length
            ? `${habits.length} thing${habits.length === 1 ? '' : 's'} came up more than once.`
            : below.length
              ? 'Nothing has come up twice. Everything below is a one-off, and a one-off is not a habit worth changing your method for.'
              : checked
                ? `Nothing was raised against your work in this range — all ${checked} checks came back clean.`
                : 'None of your work was checked in this range. Widen the range, or check whether the work you do gets rated at all.'}
        </Note>
      </CardBody>
      {habits.length ? (
        <List bare>
          {habits.map(([reason, n]) => {
            const stillHappening = recent.filter((x) => x.note === reason).length
            const usedTo = older.filter((x) => x.note === reason).length
            return (
              <ListItem
                key={reason}
                wrap
                icon={<span className="text-warning-text text-lg">⚑</span>}
                title={reason}
                detail={
                  <>
                    {n} times in {rangeLabel}
                    {stillHappening === 0 ? (
                      <>
                        {' — '}
                        <b className="text-success-text">none in the more recent half</b>
                      </>
                    ) : usedTo === 0 ? (
                      <>
                        {' — '}
                        <b className="text-warning-text">all of them recently</b>
                      </>
                    ) : null}
                    {` · On ${below.filter((x) => x.note === reason).map((x) => x.order).join(', ')}`}
                  </>
                }
                below={
                  <Banner tone="info" title="What to do next" margin={0}>
                    {QC_FIX[reason] ?? 'No practice recorded for this one yet.'}
                  </Banner>
                }
              />
            )
          })}
        </List>
      ) : null}
    </Card>
  )
}
