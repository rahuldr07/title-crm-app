import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { cx } from './style'
import type { Density } from './tablePrefs'
import { spoken, type ButtonBase, type Spoken } from './Button'

export function MatrixTable({
  label,
  min,
  style,
  className,
  density = 'comfortable',
  footer,
  children,
}: {
  label: string
  min?: number
  style?: CSSProperties
  className?: string
  density?: Density
  footer?: ReactNode[]
  children: ReactNode
}) {
  return (
    <div className="tsc max-h-[70vh] overflow-y-auto max-[561px]:max-h-none" role="region" aria-label={`${label}, scrolls sideways`} tabIndex={0}>
      <table
        className={cx(
          'mat [&_tr]:bg-card [&_td:first-child]:bg-inherit [&_tr:hover>td:first-child]:bg-tint [&_tr.clk:hover>td:first-child]:bg-brandsoft [&_tr>:first-child]:sticky [&_tr>:first-child]:left-0 [&_tr>:first-child]:z-1 [&_tr>:first-child]:shadow-[inset_-1px_0_0_var(--hair),6px_0_6px_-6px_color-mix(in_srgb,var(--foreground)_30%,transparent)] [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-2 [&_thead_th:first-child]:z-3 [&_tfoot_td]:bg-tint [&_tfoot_td]:text-right [&_tfoot_td]:font-mono [&_tfoot_td]:font-bold [&_tfoot_td:first-child]:text-left [&_tfoot_td:first-child]:font-sans',
          density === 'compact' && '[&_td]:py-1.5',
          className,
        )}
        aria-label={label}
        style={min === undefined ? style : { minWidth: min, ...style }}
      >
        {children}
        {footer ? (
          <tfoot>
            <tr>
              {footer.map((x, i) => (
                <td key={i}>{x}</td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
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
