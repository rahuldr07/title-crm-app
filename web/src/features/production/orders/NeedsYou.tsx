import { Kpi, Kpis } from '@/shared/ui/Kpi'

const TEXT: Record<string, string> = {
  late: 'Overdue orders',
  nobody: 'Unassigned orders',
  'due-soon': 'Due in 4 hours',
  waiting: 'Waiting orders',
  'my-waiting': 'Waiting orders',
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
  if (!parts.length) return null
  return (
    <div className="mb-3">
      <Kpis label="Needs you">
        {parts.map((p) => (
          <Kpi key={p.key} title={TEXT[p.key] ?? p.key} value={p.count} detail={DETAIL[p.key]} tone={p.count ? MEANING[p.key] : undefined} pressed={p.key === active} onClick={() => onPick(p.key === active ? null : p.key)} />
        ))}
      </Kpis>
    </div>
  )
}
