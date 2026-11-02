import type { CSSProperties } from 'react'
import { initials } from '@/shared/lib/format'

export function Avatar({
  name,
  conflict,
  small,
  title,
  onClick,
  style,
}: {
  name?: string | null
  conflict?: boolean
  small?: boolean
  title?: string | undefined
  onClick?: ((e: React.MouseEvent) => void) | undefined
  style?: CSSProperties
}) {
  const cls = `tf-avatar${small ? ' tf-avatar--sm' : ''}${name ? ' tf-avatar--brand' : ' tf-avatar--empty'}${conflict ? ' tf-avatar--conflict' : ''}`
  const text = name ? initials(name) : '·'
  const label = title ?? name ?? 'Unassigned'
  const unnamed = name ? {} : { 'aria-label': label }
  if (onClick) {
    return (
      <button type="button" className={cls} title={label} {...unnamed} onClick={onClick} style={style}>
        {text}
      </button>
    )
  }
  return (
    <span className={cls} title={label} style={style} {...(name ? {} : { role: 'img', ...unnamed })}>
      {text}
    </span>
  )
}

export interface Owner {
  name: string | null
  title: string
  conflict?: boolean
  onOpen?: (() => void) | undefined
}

export function Owners({ stages }: { stages: Owner[] }) {
  return (
    <span className="tf-owners">
      {stages.map((s) => (
        <Avatar
          key={s.title}
          small
          name={s.name}
          conflict={!!s.conflict}
          title={s.title}
          onClick={
            s.onOpen
              ? (e) => {
                  e.stopPropagation()
                  s.onOpen?.()
                }
              : undefined
          }
        />
      ))}
    </span>
  )
}
