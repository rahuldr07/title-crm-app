import { lazy, Suspense, useEffect, useState, type RefObject } from 'react'
import { otherDialogOpen } from '@/shared/lib/shortcuts'
import { isPaletteKey } from './paletteKey'

const loadBox = () => import('./search/SearchBox')
const SearchBox = lazy(loadBox)

export function CommandPalette({
  open,
  onOpenChange,
  landing,
  onHelp,
  enabled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  landing: RefObject<HTMLElement | null>
  onHelp: () => void
  enabled: boolean
}) {
  const [used, setUsed] = useState(false)
  if (open && !used) setUsed(true)

  useEffect(() => {
    if (!enabled) return
    const w: Partial<Window> = window
    if (w.requestIdleCallback && w.cancelIdleCallback) {
      const idle = w.requestIdleCallback(() => void loadBox())
      return () => w.cancelIdleCallback?.(idle)
    }
    const timer = window.setTimeout(() => void loadBox(), 2000)
    return () => window.clearTimeout(timer)
  }, [enabled])

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteKey(e)) return
      e.preventDefault()
      if (e.repeat || (!open && otherDialogOpen())) return
      onOpenChange(!open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange, enabled])

  return used ? (
    <Suspense fallback={null}>
      <SearchBox open={open} onOpenChange={onOpenChange} landing={landing} onHelp={onHelp} />
    </Suspense>
  ) : null
}
