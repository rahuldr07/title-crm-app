import type { ReactNode } from 'react'
import { cx } from './style'

export function Facts({ children }: { children: ReactNode }) {
  return <dl className="tf-facts">{children}</dl>
}

export function Fact({ label, children, wide, none = '—' }: { label: ReactNode; children?: ReactNode; wide?: boolean; none?: string }) {
  const empty = children === undefined || children === null || children === '' || children === false
  return (
    <div className={cx('tf-fact', wide && 'tf-fact--wide')}>
      <dt>{label}</dt>
      <dd className={empty ? 'is-none' : undefined}>{empty ? none : children}</dd>
    </div>
  )
}
