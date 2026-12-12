import { REASON_WORDS, type todayOf } from '@/domain/intake/today'
import { Chip } from '@/shared/ui/Chip'
import { Tip } from '@/shared/ui/Tip'

export function InboxToday({ today, paused }: { today: ReturnType<typeof todayOf>; paused: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-13 text-ink2">
      <Tip text={today.reasons.map(([r, n]) => `${REASON_WORDS[r] ?? r} ${n}`).join(' · ') || undefined}>
        <span tabIndex={today.reasons.length ? 0 : undefined}>
          Today: {today.waiting} new waiting · {today.automatic} automatic
        </span>
      </Tip>
      {paused ? <Chip kind="r">Automatic orders paused</Chip> : null}
    </span>
  )
}
