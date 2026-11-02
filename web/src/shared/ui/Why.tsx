import type { ReactNode } from 'react'

export function Why({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div id={id} className="tf-why">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3" y="7" width="10" height="7" rx="1.5" />
        <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
      </svg>
      <span>{children}</span>
    </div>
  )
}
