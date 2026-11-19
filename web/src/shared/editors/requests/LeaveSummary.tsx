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

export function AskResult({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 mt-4 grid gap-1 border-y border-border py-3" aria-live="polite">
      <span className="text-13 text-ink2">You are asking for</span>
      <b>{children}</b>
    </p>
  )
}
