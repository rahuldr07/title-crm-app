import type { ReactNode } from 'react'
import { Pill } from './Button'

const go = (id: string) => {
  const to = document.getElementById(id)
  if (!to) return
  to.tabIndex = -1
  to.scrollIntoView({ block: 'start' })
  to.focus({ preventScroll: true })
}

export function Sections({ items, children }: { items: readonly (readonly [string, string])[]; children: ReactNode }) {
  return (
    <div className="tf-secs">
      <nav className="tf-secs__nav" aria-label="Sections">
        {items.map(([id, label]) => (
          <Pill key={id} className="border border-input" onClick={() => go(id)}>
            {label}
          </Pill>
        ))}
      </nav>
      <div className="tf-secs__body">{children}</div>
    </div>
  )
}
