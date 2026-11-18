import { Banner } from '@/shared/ui/Banner'
import { Card } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { QC_FIX, type QcEntry } from '@/data/quality'
import { Inline, Note } from '@/shared/ui/Layout'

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
  return habits.length ? (
    <>
      <SectionHead id="mfHabits">
        What to improve: {habits.length} thing{habits.length === 1 ? '' : 's'} that came
        up more than once
      </SectionHead>
      {habits.map(([reason, n]) => {
        const stillHappening = recent.filter((x) => x.note === reason).length
        const usedTo = older.filter((x) => x.note === reason).length
        return (
          <Card padded key={reason} bottom="var(--space-3)">
            <Inline gap={12} align="flex-start">
              <span className="text-warning-strong text-lg leading-[1.2]">
                ⚑
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-base font-[650]">{reason}</div>
                <div className="text-muted-foreground text-13 mt-0.5">
                  {n} times in {rangeLabel}
                  {stillHappening === 0 ? (
                    <>
                      {' — '}
                      <b className="text-success-strong">none in the more recent half</b>
                    </>
                  ) : usedTo === 0 ? (
                    <>
                      {' — '}
                      <b className="text-warning-strong">all of them recently</b>
                    </>
                  ) : null}
                </div>
                <Banner tone="info" title="What to do next" margin="12px 0 0">
                  {QC_FIX[reason] ?? 'No practice recorded for this one yet.'}
                </Banner>
                <div className="text-muted-foreground text-13 mt-2">
                  On {below.filter((x) => x.note === reason).map((x) => x.order).join(', ')}
                </div>
              </div>
            </Inline>
          </Card>
        )
      })}
    </>
  ) : (
    <Card padded top={16}>
      <Note margin={0}>
        {below.length
          ? 'Nothing has come up twice. Everything below is a one-off, and a one-off is not a habit worth changing your method for.'
          : checked
            ? `Nothing was raised against your work in this range — all ${checked} checks came back clean.`
            :
              'None of your work was checked in this range. Widen the range, or check whether the work you do gets rated at all.'}
      </Note>
    </Card>
  )
}
