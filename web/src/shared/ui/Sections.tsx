import type { ReactNode } from 'react'
import { Pill } from './Button'

export function Sections({ items, children }: { items: readonly (readonly [string, string])[]; children: ReactNode }) {
  return (
    <div className="tf-secs">
      <nav className="tf-secs__nav" aria-label="Sections">
        {items.map(([id, label]) => (
          <Pill key={id} onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}>
            {label}
          </Pill>
        ))}
      </nav>
      <div className="tf-secs__body">{children}</div>
    </div>
  )
}
