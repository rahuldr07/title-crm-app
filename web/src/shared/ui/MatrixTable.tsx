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
    <div className="tf-table-wrap max-h-[70vh] overflow-auto" role="region" aria-label={`${label}, scrolls sideways`} tabIndex={0}>
      <table
        className={cx('tf-table tf-table--matrix tf-table--sticky tf-table--pin', density === 'compact' && 'tf-table--compact', className)}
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
