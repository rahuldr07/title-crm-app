import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import { cx } from './style'
import { spoken, type ButtonBase, type Spoken } from './Button'

export function MatrixTable({
  label,
  min,
  style,
  className,
  footer,
  plain,
  children,
}: {
  label: string
  min?: number
  style?: CSSProperties
  className?: string
  footer?: ReactNode[]
  plain?: boolean
  children: ReactNode
}) {
  return (
    <div className="tf-table-wrap overflow-auto" {...(plain ? {} : { role: 'region', 'aria-label': `${label}, scrolls sideways`, tabIndex: 0 })}>
      <table
        className={cx(plain ? 'tf-table' : 'tf-table tf-table--matrix tf-table--sticky tf-table--pin', className)}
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
