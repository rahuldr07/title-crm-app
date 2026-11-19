import type { ReactNode, Ref } from 'react'

export function List({ children, bare, ref }: { children: ReactNode; bare?: boolean; ref?: Ref<HTMLDivElement> }) {
  return (
    <div ref={ref} className={bare ? 'tf-list tf-list--bare rounded-none border-0' : 'tf-list'}>
      {children}
    </div>
  )
}

export function ListItem({
  icon,
  title,
  detail,
  right,
  below,
  onClick,
  wrap,
  disabled,
}: {
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  right?: ReactNode
  below?: ReactNode
  onClick?: () => void
  wrap?: boolean
  disabled?: boolean
}) {
  const inner = (
    <>
      <span>{icon}</span>
      <span className={icon ? undefined : 'col-span-2'}>
        <b>{title}</b>
        {detail ? <small>{detail}</small> : null}
      </span>
      <span>{right}</span>
      {below ? <div className="col-span-full">{below}</div> : null}
    </>
  )
  return onClick ? (
    <button type="button" data-wrap={wrap || undefined} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div data-wrap={wrap || undefined} aria-disabled={disabled || undefined} className={disabled ? 'text-ink2 [&_b]:font-normal' : undefined}>
      {inner}
    </div>
  )
}
