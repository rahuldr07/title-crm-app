import { Press } from '@/shared/ui/Button'
import { cn } from '@/shared/lib/cn'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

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
  dots: { key: string; colour: string }[]
}

export function MonthCalendar({ cells, onPick }: { cells: CalCell[]; onPick: (key: string) => void }) {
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
          className={cn('tf-cal__d', c.out && 'is-out', c.off && 'is-off', c.today && 'is-today')}
          aria-pressed={c.selected}
          label={c.today ? `${c.label}, today` : c.label}
          onClick={() => onPick(c.key)}
        >
          <span className="tf-cal__n">{c.n}</span>
          {c.holiday ? (
            <span className="tf-cal__ev is-holiday" title={c.holiday}>
              {c.holiday}
            </span>
          ) : null}
          {c.dots.length ? (
            <>
              <span className="tf-cal__dots">
                {c.dots.map((d) => (
                  <i key={d.key} style={{ background: d.colour }} />
                ))}
              </span>
              <span className="tf-cal__ev">{c.text}</span>
            </>
          ) : null}
        </Press>
      ))}
    </div>
  )
}
