import type { ReactNode } from 'react'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { hm, ist, shiftHours, worked, type RestState } from '@/domain/attendance/workingDay'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { DayMark, Shift } from '@/data/types'
import { Inline } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'

export function TodayCard({
  shift,
  mark,
  rest,
  actions,
}: {
  shift: Shift
  mark: DayMark | null
  rest: RestState | null
  actions: ReactNode
}) {
  return (
    <Card padded bottom={16}>
      <Inline wrap gap={16}>
        <div className="flex-1 min-w-55">
          <Label>Today — {fmtDate(now())}</Label>
          <div className="text-body mt-1.5">
            <Chip kind={shift.c}>{shift.n}</Chip>{' '}
            <span className="text-muted-foreground">
              {shiftHours(shift)}
            </span>
          </div>
          {mark ? (
            <>
              <div className="text-muted-foreground text-small mt-2">
                In at <b className="font-mono tabular-nums">{ist(mark.in)}</b>
                {mark.out ? (
                  <>
                    {' · out at '}
                    <b className="font-mono tabular-nums">{ist(mark.out)}</b> · <b>{hm(worked(mark))}</b>
                  </>
                ) : (
                  ' · still working'
                )}
                {mark.late ? <span className="text-warn"> · {mark.late} minutes late</span> : null}
              </div>
              <div className="text-muted-foreground text-label mt-1">
                {mark.inside ? <span className="text-ok">✓</span> : <span className="text-warn">◷</span>}{' '}
                {mark.where}
                {mark.acc ? ` · accurate to ${mark.acc} m` : ''}
              </div>
            </>
          ) : (
            <div className="text-muted-foreground text-small mt-2">
              Not marked yet. Checking in asks the browser where you are.
            </div>
          )}
        </div>
        <Inline wrap gap={9}>{actions}</Inline>
      </Inline>

      {rest ? (
        <Banner tone={rest.ok ? 'success' : 'warning'} title={rest.ok ? 'Rest break taken' : 'No rest break yet'} margin="12px 0 0">
          {rest.msg}
        </Banner>
      ) : null}

      {mark?.breakMins ? (
        <div className="text-muted-foreground text-label mt-2">
          Break: {mark.breakMins} minutes
          {mark.breakIn && !mark.breakOut ? ' — on a break now' : ''}
        </div>
      ) : null}
    </Card>
  )
}
