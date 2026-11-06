import type { ReactNode } from 'react'

export interface PhoneRow {
  id: string
  title: ReactNode
  facts: [string, ReactNode][]
}

export function PhoneCards({ label, rows }: { label: string; rows: PhoneRow[] }) {
  return (
    <ul className="tf-cards" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id} className="tf-cards__item">
          <div className="tf-cards__main">
            <div className="tf-cards__title">{r.title}</div>
            <dl className="tf-cards__facts">
              {r.facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt>{k}</dt>
                  <dd className="font-mono tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </li>
      ))}
    </ul>
  )
}
