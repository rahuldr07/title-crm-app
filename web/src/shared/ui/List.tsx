import type { ReactNode } from 'react'

export function List({ children, bare }: { children: ReactNode; bare?: boolean }) {
  return <div className={bare ? 'tf-list rounded-none border-0' : 'tf-list'}>{children}</div>
}

export function ListItem({
  icon,
  title,
  detail,
  right,
  below,
  onClick,
}: {
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  right?: ReactNode
  below?: ReactNode
  onClick?: () => void
}) {
  const inner = (
    <>
      <span>{icon}</span>
      <span>
        <b>{title}</b>
        {detail ? <small>{detail}</small> : null}
      </span>
      <span>{right}</span>
      {below ? <div className="col-span-full">{below}</div> : null}
    </>
  )
  return onClick ? (
    <button type="button" onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div>{inner}</div>
  )
}
