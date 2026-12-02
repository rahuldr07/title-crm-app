import { stepLine } from '@/domain/intake/history'
import type { IntakeEvent } from '@/domain/intake/intake.api'
import { istStamp } from '@/shared/lib/ist'
import { Timeline } from './DetailList'

export function IntakeHistory({ events, from }: { events: readonly IntakeEvent[]; from?: string | undefined }) {
  if (!events.length) return <p className="tf-muted">Nothing has been recorded for this mail yet.</p>
  return (
    <Timeline
      entries={events.map((e, i) => {
        const { text, tone } = stepLine(e, from)
        return { id: `${i}-${e.at}`, when: istStamp(e.at), who: text, what: null, tone }
      })}
    />
  )
}
