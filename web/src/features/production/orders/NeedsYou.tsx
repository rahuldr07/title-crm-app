import { LinkButton, Pill } from '@/shared/ui/Button'

const TEXT: Record<string, string> = {
  late: 'Late',
  nobody: 'Nobody on it',
  'due-soon': 'Due soon',
  waiting: 'Waiting',
  'my-waiting': 'Waiting',
}

export function NeedsYou({ items, active, onPick }: { items: readonly { key: string; count: number }[]; active: string; onPick: (key: string | null) => void }) {
  const parts = items.filter((i) => TEXT[i.key] && (i.count > 0 || i.key === active))
  if (!parts.length) return null
  const on = parts.some((p) => p.key === active)
  return (
    <div role="group" aria-label="Needs you" className="m-0 mb-3 flex items-center gap-2 overflow-x-auto pb-1 text-sm">
      <span className="shrink-0 font-semibold">Needs you</span>
      {parts.map((p) => (
        <Pill key={p.key} on={p.key === active} urgent={p.key === 'late' && p.count > 0} count={p.count} className="shrink-0" onClick={() => onPick(p.key === active ? null : p.key)}>
          {TEXT[p.key]}
        </Pill>
      ))}
      {on ? (
        <LinkButton className="shrink-0" onClick={() => onPick(null)}>
          Clear
        </LinkButton>
      ) : null}
    </div>
  )
}
