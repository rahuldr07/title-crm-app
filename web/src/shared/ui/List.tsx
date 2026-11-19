import type { ReactNode, Ref } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Anchor } from './Anchor'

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
  href,
  wrap,
  disabled,
}: {
  icon?: ReactNode
  title: ReactNode
  detail?: ReactNode
  right?: ReactNode
  below?: ReactNode
  onClick?: () => void
  href?: string
  wrap?: boolean
  disabled?: boolean
}) {
  const navigate = useGo()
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
  if (href)
    return (
      <Anchor href={href} go={() => navigate({ to: href })} data-wrap={wrap || undefined}>
        {inner}
      </Anchor>
    )
  return onClick ? (
    <button type="button" data-wrap={wrap || undefined} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div data-wrap={wrap || undefined} className={disabled ? 'text-ink2 [&_b]:font-normal' : undefined}>
      {inner}
    </div>
  )
}
