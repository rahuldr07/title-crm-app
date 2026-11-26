import { LinkButton } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'

const TEXT: Record<string, string> = {
  late: 'Late',
  nobody: 'Nobody on it',
  'due-soon': 'Due soon',
  waiting: 'Waiting',
  'my-waiting': 'Waiting',
}

const MEANING: Record<string, 'bad' | 'warn' | undefined> = { late: 'bad', nobody: 'warn' }

export function NeedsYou({ items, active, onPick }: { items: readonly { key: string; count: number }[]; active: string; onPick: (key: string | null) => void }) {
  const parts = items.filter((i) => TEXT[i.key] && (i.count > 0 || i.key === active))
  if (!parts.length) return null
  const on = parts.some((p) => p.key === active)
  return (
    <div className="mb-3 grid gap-2">
      <Kpis label="Needs you">
        {parts.map((p) => (
          <Kpi key={p.key} title={TEXT[p.key] ?? p.key} value={p.count} tone={p.count ? MEANING[p.key] : undefined} pressed={p.key === active} onClick={() => onPick(p.key === active ? null : p.key)} />
        ))}
      </Kpis>
      {on ? (
        <LinkButton className="justify-self-start" onClick={() => onPick(null)}>
          Clear
        </LinkButton>
      ) : null}
    </div>
  )
}
