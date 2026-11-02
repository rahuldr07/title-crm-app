import type { ReactNode } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { cx } from '@/shared/ui/style'

export interface FocusCard {
  key: string
  title: string
  value: ReactNode
  detail: ReactNode
  count?: number
  tone?: 'alert' | 'warn' | undefined
}

export function FocusKpis({
  cards,
  focus,
  onFocus,
}: {
  cards: FocusCard[]
  focus: string
  onFocus: (key: string) => void
}) {
  return (
    <Kpis>
      {cards.map((c) => {
        const on = focus === c.key
        const live = c.count === undefined || c.count > 0
        return (
          <Kpi
            key={c.key}
            title={c.title}
            value={c.value}
            tone={c.tone}
            selected={on}
            onClick={live ? () => onFocus(on ? 'all' : c.key) : undefined}
            detail={
              <>
                {c.detail}
                {live ? (
                  <span className={cx(on ? 'brand' : 'gr', 'text-eyebrow')}>
                    {' '}
                    · {on ? 'showing these' : 'click to see'}
                  </span>
                ) : null}
              </>
            }
          />
        )
      })}
    </Kpis>
  )
}

export function FocusHead({
  title,
  children,
  onBack,
}: {
  title: ReactNode
  children?: ReactNode
  onBack: () => void
}) {
  return (
    <div className="bnr b mt-3.5">
      <span className="bi">▤</span>
      <div>
        <div className="bt">{title}</div>
        {children ? <div className="bs">{children}</div> : null}
      </div>
      <div className="ba">
        <Btn variant="outline" size="sm" onClick={onBack}>
          Back to the report
        </Btn>
      </div>
    </div>
  )
}
