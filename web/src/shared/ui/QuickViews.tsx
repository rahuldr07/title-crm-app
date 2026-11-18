import { Pill } from './Button'
import { Combobox } from './Combobox'

export interface QuickView {
  key: string
  label: string
  count?: number | undefined
  urgent?: boolean | undefined
  tone?: 'waiting' | undefined
}

const OUT = 4

export function QuickViews({ views, active, onPick, out: first = OUT, moreLabel = 'More' }: { views: QuickView[]; active: string; onPick: (key: string) => void; out?: number; moreLabel?: string }) {
  const out = views.length > first + 1 ? views.slice(0, first) : views
  const rest = views.slice(out.length)
  return (
    <>
      {out.map((p) => (
        <Pill key={p.key} urgent={!!p.urgent} tone={p.tone} on={p.key === active} count={p.count ?? null} onClick={() => onPick(p.key)}>
          {p.label}
        </Pill>
      ))}
      {rest.length ? (
        <Combobox
          facet="pill"
          label={moreLabel}
          options={rest.map((p) => ({ v: p.key, label: p.label, ...(p.count === undefined ? {} : { meta: String(p.count) }) }))}
          value={rest.some((p) => p.key === active) ? active : ''}
          onChange={(v) => onPick(v || out[0]?.key || 'all')}
        />
      ) : null}
    </>
  )
}
