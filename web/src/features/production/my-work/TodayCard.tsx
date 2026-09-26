import type { ReactNode } from 'react'
import { Card, Label } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { hm, ist, shiftHours, worked, type RestState } from '@/domain/attendance/workingDay'
import { fmtDate } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import type { DayMark, Shift } from '@/data/types'
import { Inline } from '@/shared/ui/Layout'
import { cx } from '@/shared/ui/style'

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
            <span className="gr">
              {shiftHours(shift)}
            </span>
          </div>
          {mark ? (
            <>
              <div className="gr text-small mt-1.75">
                In at <b className="mono">{ist(mark.in)}</b>
                {mark.out ? (
                  <>
                    {' · out at '}
                    <b className="mono">{ist(mark.out)}</b> · <b>{hm(worked(mark))}</b>
                  </>
                ) : (
                  ' · still working'
                )}
                {mark.late ? <span className="warn"> · {mark.late} minutes late</span> : null}
              </div>
              <div className="gr text-label mt-0.75">
                {mark.inside ? <span className="ok">✓</span> : <span className="warn">◷</span>}{' '}
                {mark.where}
                {mark.acc ? ` · accurate to ${mark.acc} m` : ''}
              </div>
            </>
          ) : (
            <div className="gr text-small mt-1.75">
              Not marked yet. Checking in asks the browser where you are.
            </div>
          )}
        </div>
        <Inline wrap gap={9}>{actions}</Inline>
      </Inline>

      {rest ? (
        <div
          className="rw rounded-[9px] py-2.75 px-3.25 mt-3"
          style={{ background: rest.ok ? 'var(--oktint)' : 'var(--warntint)' }}
        >
          <span className={cx(rest.ok ? 'ok' : 'warn', 'text-lead')}>
            {rest.ok ? '✓' : '◷'}
          </span>
          <span>
            <b>{rest.ok ? 'Rest break taken' : 'No rest break yet'}</b>
            <div className="sd">{rest.msg}</div>
          </span>
          <span />
        </div>
      ) : null}

      {mark?.breakMins ? (
        <div className="gr text-label mt-2">
          Break: {mark.breakMins} minutes
          {mark.breakIn && !mark.breakOut ? ' — on a break now' : ''}
        </div>
      ) : null}
    </Card>
  )
}
