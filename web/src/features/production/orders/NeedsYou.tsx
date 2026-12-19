import { useVariant } from '@/shared/lib/appearance'
import { LinkButton, Pill } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'

const LONG: Record<string, string> = {
  late: 'Overdue orders',
  nobody: 'Unassigned orders',
  'due-soon': 'Due in 4 hours',
  waiting: 'Waiting orders',
  'my-waiting': 'Waiting orders',
}

const TEXT: Record<string, string> = {
  late: 'Late',
  nobody: 'Nobody on it',
  'due-soon': 'Due soon',
  waiting: 'Waiting',
  'my-waiting': 'Waiting',
}

const DETAIL: Record<string, string> = {
  late: 'Past the promised due time',
  nobody: 'Waiting for staff assignment',
  'due-soon': 'Upcoming deadline',
  waiting: 'Deadline paused',
  'my-waiting': 'Deadline paused',
}

const MEANING: Record<string, 'bad' | 'warn' | undefined> = { late: 'bad', nobody: 'warn' }

export function NeedsYou({ items, active, onPick }: { items: readonly { key: string; count: number }[]; active: string; onPick: (key: string | null) => void }) {
  const parts = items.filter((i) => TEXT[i.key] && (i.count > 0 || i.key === active))
  const reference = useVariant() === 'reference'
  if (!parts.length) return null
  return (
    reference ? (
      <div className="mb-3">
        <Kpis label="Needs you">
          {parts.map((p) => (
            <Kpi key={p.key} title={LONG[p.key] ?? p.key} value={p.count} detail={DETAIL[p.key]} tone={p.count ? MEANING[p.key] : undefined} pressed={p.key === active} onClick={() => onPick(p.key === active ? null : p.key)} />
          ))}
        </Kpis>
      </div>
    ) : (
      <div role="group" aria-label="Needs you" className="m-0 flex min-w-0 items-center gap-2 overflow-x-auto text-sm">
        <span className="shrink-0 font-semibold">Needs you</span>
        {parts.map((p) => (
          <Pill key={p.key} on={p.key === active} urgent={p.key === 'late' && p.count > 0} count={p.count} className="shrink-0" onClick={() => onPick(p.key === active ? null : p.key)}>
            {TEXT[p.key]}
          </Pill>
        ))}
        {parts.some((p) => p.key === active) ? (
          <LinkButton className="shrink-0" onClick={() => onPick(null)}>
            Clear
          </LinkButton>
        ) : null}
      </div>
    )
  )
}
