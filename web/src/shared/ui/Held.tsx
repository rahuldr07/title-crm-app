import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'

const HOLD = 700

const pressable = (e: SyntheticEvent) => (e.target as Element).closest('button, a')

export interface HoldScope {
  last: () => number
  mark: (at: number) => void
}

export function holdScope(): HoldScope {
  let at = -Infinity
  return {
    last: () => at,
    mark: (t) => {
      at = t
    },
  }
}

export function Held({
  children,
  onPress,
  scope,
  fresh,
  className = 'contents',
}: {
  children: ReactNode
  onPress?: (at: Element) => void
  scope?: HoldScope
  fresh?: boolean
  className?: string
}) {
  const [own] = useState(holdScope)
  const pressed = scope ?? own
  useEffect(() => {
    if (!fresh) return
    pressed.mark(performance.now())
    return () => pressed.mark(performance.now())
  }, [fresh, pressed])
  const held = (e: SyntheticEvent) => {
    if (!pressable(e) || e.timeStamp - pressed.last() >= HOLD) return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return (
    <div
      className={className}
      onPointerDownCapture={held}
      onClickCapture={(e) => {
        const hit = pressable(e)
        if (held(e) || !hit || hit.matches('[aria-haspopup], [data-step]') || hit.closest('[role="menu"]')) return
        pressed.mark(e.timeStamp)
        onPress?.(hit)
      }}
    >
      {children}
    </div>
  )
}
