import type { ReactNode } from 'react'

export function KeyValues({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="tf-kv">
      {rows.map(([k, v], i) => (
        <div key={i} style={{ display: 'contents' }}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export interface TimelineEntry {
  id: string
  when: ReactNode
  who: ReactNode
  what: ReactNode
  current?: boolean
  tone?: 'ok' | 'warn' | 'bad' | undefined
  kind?: 'move' | 'note' | 'charge' | 'waiting' | 'rating' | undefined
  quote?: ReactNode
  action?: ReactNode
}

export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <ol className="tf-timeline">
      {entries.map((e) => (
        <li className={`tf-timeline__ev${e.current ? ' is-now' : ''}`} data-kind={e.kind} data-tone={e.tone} key={e.id}>
          <span className="tf-timeline__t">{e.when}</span>
          <span className="tf-timeline__rail" />
          <div className="tf-timeline__body">
            <div className="tf-timeline__main">
              <b>{e.who}</b>
              {e.what}
              {e.quote ? <blockquote className="tf-timeline__quote">{e.quote}</blockquote> : null}
            </div>
            {e.action ? <div className="tf-timeline__action">{e.action}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  )
}

export function DetailRow({
  label,
  value,
  last,
  gap,
  padding = '7px 0',
  center,
  labelClass,
}: {
  label: ReactNode
  value: ReactNode
  last?: boolean
  gap?: number
  padding?: string
  center?: boolean
  labelClass?: string
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        ...(center ? { alignItems: 'center' } : {}),
        ...(gap === undefined ? {} : { gap }),
        padding,
        fontSize: 'var(--text-sm)',
        ...(last ? {} : { borderBottom: '1px solid var(--border)' }),
      }}
    >
      <span className={labelClass ?? 'text-ink2'}>{label}</span>
      <span style={{ textAlign: 'right', fontWeight: 'var(--weight-semibold)' }}>{value}</span>
    </div>
  )
}

export function DetailList({ rows, gap }: { rows: [string, ReactNode][]; gap?: number }) {
  return (
    <>
      {rows.map(([label, value]) => (
        <DetailRow key={label} label={label} value={value} {...(gap === undefined ? {} : { gap })} />
      ))}
    </>
  )
}
