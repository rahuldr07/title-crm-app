import type { ReactNode } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { cx } from '@/shared/ui/style'
import { Banner } from '@/shared/ui/Banner'

export interface FocusCard {
  key: string
  title: string
  value: ReactNode
  detail: ReactNode
  count?: number
  tone?: 'bad' | 'warn' | undefined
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
    <Kpis plain>
      {cards.map((c) => {
        const on = focus === c.key
        const live = c.count === undefined || c.count > 0
        return (
          <Kpi
            key={c.key}
            title={c.title}
            value={c.value}
            tone={c.tone}
            pressed={on}
            onClick={live ? () => onFocus(on ? 'all' : c.key) : undefined}
            detail={
              <>
                {c.detail}
                {live ? (
                  <>
                    {' '}
                    <span className={cx(on ? 'text-primary' : 'text-foreground', 'text-xs whitespace-nowrap')}>
                      · {on ? 'showing these' : 'show these'}
                    </span>
                  </>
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
    <Banner tone="info" className="mt-3.5" title={<>{title}</>} action={<><Btn variant="outline" size="sm" onClick={onBack}>
          Back to the report
        </Btn></>}>{children ? <div className="mt-1 text-13">{children}</div> : null}</Banner>
  )
}
