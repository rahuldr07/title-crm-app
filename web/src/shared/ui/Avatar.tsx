import type { CSSProperties } from 'react'
import { initials } from '@/shared/lib/format'

export function Avatar({
  name,
  conflict,
  small,
  big,
  state,
  title,
  label: named,
  onClick,
  style,
}: {
  name?: string | null
  conflict?: boolean
  small?: boolean
  big?: boolean
  state?: 'in' | 'work' | 'break' | 'away' | 'off' | undefined
  title?: string | undefined
  label?: string | undefined
  onClick?: ((e: React.MouseEvent) => void) | undefined
  style?: CSSProperties
}) {
  const cls = `tf-avatar${small ? ' tf-avatar--sm' : big ? ' tf-avatar--lg' : ''}${name ? ' tf-avatar--brand' : ' tf-avatar--empty'}${conflict ? ' tf-avatar--conflict' : ''}`
  const text = name ? initials(name) : '·'
  const label = title ?? name ?? 'Unassigned'
  const unnamed = named ? { 'aria-label': named } : name ? {} : { 'aria-label': label }
  if (onClick) {
    return (
      <button type="button" className={cls} data-state={state} title={label} {...unnamed} onClick={onClick} style={style}>
        {text}
      </button>
    )
  }
  return (
    <span className={cls} data-state={state} title={label} style={style} {...(name ? {} : { role: 'img', ...unnamed })}>
      {text}
    </span>
  )
}

export interface Owner {
  name: string | null
  title: string
  conflict?: boolean
  now?: boolean
  onOpen?: (() => void) | undefined
}

export function Owners({ stages }: { stages: Owner[] }) {
  const held = stages.filter((s) => s.name)
  const open = stages.filter((s) => !s.name)
  const waiting = open.some((s) => s.now) || !held.length
  return (
    <span className="tf-owners">
      {held.map((s) => (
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
      {waiting && open.length ? (
        <span className="tf-owners__none" title={open.map((s) => s.title).join('\n')}>
          Unassigned
        </span>
      ) : null}
    </span>
  )
}
