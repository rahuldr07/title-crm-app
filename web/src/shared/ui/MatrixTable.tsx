import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { cx } from './style'
import { spoken, type ButtonBase, type Spoken } from './Button'

export function MatrixTable({
  label,
  min,
  style,
  className,
  children,
}: {
  label: string
  min?: number
  style?: CSSProperties
  className?: string
  children: ReactNode
}) {
  return (
    <table
      className={cx(
        'mat [&_tr]:bg-card [&_td:first-child]:bg-inherit [&_tr:hover>td:first-child]:bg-tint [&_tr.clk:hover>td:first-child]:bg-brandsoft [&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-1 [&_tr>:first-child]:shadow-[inset_-1px_0_0_var(--hair),6px_0_6px_-6px_color-mix(in_srgb,var(--foreground)_30%,transparent)]',
        className,
      )}
      aria-label={label}
      style={min === undefined ? style : { minWidth: min, ...style }}
    >
      {children}
    </table>
  )
}

export function Th({
  num,
  scope = 'col',
  style,
  ...rest
}: Omit<ComponentProps<'th'>, 'scope'> & { num?: boolean; scope?: 'col' | 'row' | 'colgroup' | 'rowgroup' }) {
  return <th scope={scope} style={num ? { textAlign: 'right', ...style } : style} {...rest} />
}

export function CellButton({ style, label, ...rest }: ButtonBase & Spoken) {
  return <button type="button" style={{ font: 'inherit', color: 'inherit', ...style }} {...spoken(label)} {...rest} />
}
