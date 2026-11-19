import type { ReactNode } from 'react'

export interface PhoneRow {
  id: string
  title: ReactNode
  facts: [string, ReactNode][]
}

const SHOWN = 3

const Facts = ({ facts }: { facts: [string, ReactNode][] }) => (
  <dl className="tf-cards__facts">
    {facts.map(([k, v]) => (
      <div key={k} className="contents">
        <dt>{k}</dt>
        <dd className="font-mono tabular-nums">{v}</dd>
      </div>
    ))}
  </dl>
)

export function PhoneCards({ label, rows }: { label: string; rows: PhoneRow[] }) {
  return (
    <ul className="tf-cards" aria-label={label}>
      {rows.map((r) => (
        <li key={r.id} className="tf-cards__item">
          <div className="tf-cards__main">
            <div className="tf-cards__title">{r.title}</div>
            <Facts facts={r.facts.slice(0, SHOWN)} />
            {r.facts.length > SHOWN ? (
              <details className="mt-1 text-13">
                <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary">Show {r.facts.length - SHOWN} more</summary>
                <div className="mt-1">
                  <Facts facts={r.facts.slice(SHOWN)} />
                </div>
              </details>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}
