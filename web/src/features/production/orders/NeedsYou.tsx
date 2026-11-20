import { LinkButton } from '@/shared/ui/Button'
import { Fragment } from 'react'

const TEXT: Record<string, (n: number) => string> = {
  late: (n) => `${n} late`,
  nobody: (n) => `${n} with nobody on ${n === 1 ? 'it' : 'them'}`,
  'due-soon': (n) => `${n} due soon`,
  waiting: (n) => `${n} waiting`,
  'my-waiting': (n) => `${n} waiting`,
}

export function NeedsYou({ items, active, onPick }: { items: readonly { key: string; count: number }[]; active: string; onPick: (key: string | null) => void }) {
  const parts = items.filter((i) => TEXT[i.key] && (i.count > 0 || i.key === active))
  if (!parts.length) return null
  return (
    <p className="m-0 mb-3 flex flex-wrap items-center gap-x-2 gap-y-3 text-sm">
      <span className="font-semibold">Needs you:</span>
      {parts.map((p, i) => (
        <Fragment key={p.key}>
          {i ? <span aria-hidden="true">·</span> : null}
          <LinkButton className={p.key === 'late' ? 'text-danger-text' : 'text-foreground'} aria-pressed={p.key === active} onClick={() => onPick(p.key === active ? null : p.key)}>
            {TEXT[p.key]!(p.count)}
          </LinkButton>
        </Fragment>
      ))}
    </p>
  )
}
