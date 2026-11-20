import type { ReactNode } from 'react'

export function LeaveSummary({ days, left, unpaid, bad }: { days: ReactNode; left: ReactNode; unpaid: ReactNode; bad?: boolean }) {
  return (
    <p className="m-0 mr-auto min-w-0 font-medium tabular-nums max-sm:order-1" aria-live="polite">
      {days}
      {left === null ? null : <> · {left} left after</>}
      {bad ? <span className="text-danger-text"> · {unpaid} unpaid</span> : null}
    </p>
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
