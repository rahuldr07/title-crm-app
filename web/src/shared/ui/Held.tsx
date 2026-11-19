import { useRef, type ReactNode, type SyntheticEvent } from 'react'

const HOLD = 700

const pressable = (e: SyntheticEvent) => (e.target as Element).closest('button, a')

export function Held({ children, onPress }: { children: ReactNode; onPress?: (at: Element) => void }) {
  const pressed = useRef(-Infinity)
  const held = (e: SyntheticEvent) => {
    if (!pressable(e) || e.timeStamp - pressed.current >= HOLD) return false
    e.preventDefault()
    e.stopPropagation()
    return true
  }
  return (
    <div
      className="contents"
      onPointerDownCapture={held}
      onClickCapture={(e) => {
        const hit = pressable(e)
        if (held(e) || !hit || hit.hasAttribute('aria-haspopup')) return
        pressed.current = e.timeStamp
        onPress?.(hit)
      }}
    >
      {children}
    </div>
  )
}
