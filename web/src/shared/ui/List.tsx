import type { ReactNode } from 'react'

export function List({ children }: { children: ReactNode }) {
  return <div className="tf-list">{children}</div>
}

export function ListItem({
  icon,
  title,
  detail,
  right,
  onClick,
}: {
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  right?: ReactNode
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
