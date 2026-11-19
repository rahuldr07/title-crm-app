import { useRef, type ReactNode, type SyntheticEvent } from 'react'

const HOLD = 700

const button = (e: SyntheticEvent) => (e.target as Element).closest('button, a')

export function PeekActions({ children }: { children: ReactNode }) {
  const pressed = useRef(-Infinity)
  const held = (e: SyntheticEvent) => {
    if (!button(e) || e.timeStamp - pressed.current >= HOLD) return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return (
    <div
      className="contents"
      onPointerDownCapture={held}
      onClickCapture={(e) => {
        const hit = button(e)
        if (held(e) || !hit || hit.hasAttribute('aria-haspopup') || hit.closest('[role="menu"]')) return
        pressed.current = e.timeStamp
      }}
    >
      {children}
    </div>
  )
}
