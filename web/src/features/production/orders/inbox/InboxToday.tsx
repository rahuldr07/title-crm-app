import { REASON_WORDS, type todayOf } from '@/domain/intake/today'
import { Btn } from '@/shared/ui/Button'
import { Note } from '@/shared/ui/Layout'

export function InboxToday({ today, paused, onOpen }: { today: ReturnType<typeof todayOf>; paused: boolean; onOpen: () => void }) {
  return (
    <div className="mb-3 flex flex-col items-start gap-1">
      <Btn variant="ghost" size="sm" onClick={onOpen}>
        Done automatically today: {today.automatic}
      </Btn>
      <p className="text-13 text-ink2">
        {today.reasons.length ? `Waiting today: ${today.reasons.map(([r, n]) => `${REASON_WORDS[r] ?? r} ${n}`).join(' · ')}` : 'Nothing from today is waiting.'}
      </p>
      {paused ? <Note>Automatic orders from mail are paused for the whole company.</Note> : null}
    </div>
  )
}
