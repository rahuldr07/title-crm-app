import { Fragment, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { cardLayout, cellText, type CardRole } from '@/shared/lib/tableGrid'
import { cellBody, type Cell } from './TableCells'
import { Empty } from './Banner'

export const HIDE_BELOW = {
  sm: 'max-[639px]:hidden',
  md: 'max-[819px]:hidden',
  lg: 'max-[1023px]:hidden',
  xl: 'max-[1279px]:hidden',
} as const

export type Breakpoint = keyof typeof HIDE_BELOW

interface CardRow {
  id: string
  c: Cell[]
  onClick?: (() => void) | undefined
  label?: string | undefined
  className?: string | undefined
  head?: string | undefined
  count?: number | undefined
}

export function TableCards({ cols, rows, noun, emptyText, empty }: { cols: (CardRole & { l: string })[]; rows: CardRow[]; noun: string; emptyText: string; empty?: ReactNode }) {
  const { primary, secondary, actions } = cardLayout(cols)
  if (!rows.length) return emptyText || empty ? <Empty action={empty}>{emptyText}</Empty> : null
  return (
    <ul className="tf-cards" aria-label={noun}>
      {rows.map((r) => (
        <Fragment key={r.id}>
          {r.head === undefined ? null : (
            <li className="tf-cards__group">
              <h3>
                {r.head} <span>{r.count}</span>
              </h3>
            </li>
          )}
          <li data-row-id={r.id} className={cn('tf-cards__item', r.className)}>
            {r.onClick ? <button type="button" className="tf-cards__open" aria-label={r.label ?? cellText(r.c[primary])} onClick={r.onClick} /> : null}
            <div className="tf-cards__main">
              <div className="tf-cards__title">{cellBody(r.c[primary] ?? {})}</div>
              <dl className="tf-cards__facts">
                {secondary.filter((i) => !r.c[i]?.hidden).map((i) => (
                  <div key={i}>
                    <dt>{cols[i]?.l}</dt>
                    <dd>{cellBody(r.c[i] ?? {})}</dd>
                  </div>
                ))}
              </dl>
            </div>
            {actions >= 0 ? <div className="tf-cards__actions">{cellBody(r.c[actions] ?? {})}</div> : null}
          </li>
        </Fragment>
      ))}
    </ul>
  )
}

export function MoreRight() {
  return (
    <span className="tf-edge">
      <span className="tf-edge__more" aria-hidden="true">
        →
      </span>
      <span className="tf-sr-only">More columns, scroll sideways</span>
    </span>
  )
}
