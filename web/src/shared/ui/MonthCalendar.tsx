import { Press } from '@/shared/ui/Button'
import { cn } from '@/shared/lib/cn'
import { Chip } from '@/shared/ui/Chip'
import type { ChipKind } from '@/data/types'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const TINT: Record<ChipKind, string> = {
  v: 'var(--success-text)',
  b: 'var(--primary)',
  r: 'var(--warning-text)',
  d: 'var(--danger-text)',
  n: 'var(--foreground)',
}

export interface CalCell {
  key: string
  n: number
  out: boolean
  off: boolean
  today: boolean
  selected: boolean
  label: string
  holiday?: string | undefined
  text?: string | undefined
  events?: { key: string; name: string; kind: ChipKind }[]
  more?: number
  dots: { key: string; colour: string }[]
}

export function MonthCalendar({ cells, onPick, compact }: { cells: CalCell[]; onPick: (key: string) => void; compact?: boolean }) {
  return (
    <div className="tf-cal">
      {WEEKDAYS.map((w) => (
        <div key={w} className="tf-cal__h">
          {w}
        </div>
      ))}
      {cells.map((c) => (
        <Press
          key={c.key}
          className={cn('tf-cal__d', compact && 'min-h-14', c.out && 'is-out', c.off && 'is-off', c.today && 'is-today')}
          aria-pressed={c.selected}
          label={c.today ? `${c.label}, today` : c.label}
          onClick={() => onPick(c.key)}
        >
          <span className="tf-cal__n">{c.n}</span>
          {c.holiday && !compact ? (
            <span className="tf-cal__ev is-holiday" title={c.holiday}>
              {c.holiday}
            </span>
          ) : null}
          {c.dots.length || c.holiday ? (
            <span className={cn('tf-cal__dots', compact && 'flex')} aria-hidden="true">
              {c.holiday ? <i className={compact ? 'rounded-none bg-warning-text' : 'rounded-xs bg-warning-text'} /> : null}
              {c.dots.map((d) => (
                <i key={d.key} style={{ background: d.colour }} />
              ))}
            </span>
          ) : null}
          {compact ? null : c.events ? (
            <span className="tf-cal__chips grid w-full gap-1 [&_.tf-badge]:max-w-full [&_.tf-badge]:min-w-0">
              {c.events.map((e) => (
                <Chip key={e.key} kind={e.kind}>
                  <span className="min-w-0 truncate">{e.name}</span>
                </Chip>
              ))}
              {c.more ? <span className="text-xs font-semibold">+{c.more} more</span> : null}
            </span>
          ) : c.dots.length ? (
            <span className="tf-cal__ev">{c.text}</span>
          ) : null}
        </Press>
      ))}
    </div>
  )
}
