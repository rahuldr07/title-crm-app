import type { ReactNode } from 'react'

export function LeaveSummary({ days, left, unpaid, bad }: { days: ReactNode; left: ReactNode; unpaid: ReactNode; bad?: boolean }) {
  return (
    <dl className="tf-sum" aria-live="polite">
      <div>
        <dt>Days</dt>
        <dd>{days}</dd>
      </div>
      <div>
        <dt>Left after</dt>
        <dd>{left}</dd>
      </div>
      <div>
        <dt>Unpaid</dt>
        <dd data-tone={bad ? 'bad' : undefined}>{unpaid}</dd>
      </div>
    </dl>
  )
}
