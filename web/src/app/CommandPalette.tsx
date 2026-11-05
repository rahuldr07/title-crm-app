import { lazy, Suspense, useEffect, useState, type RefObject } from 'react'
import { otherDialogOpen } from '@/shared/lib/shortcuts'
import { isPaletteKey } from './paletteKey'

const SearchPalette = lazy(() => import('./SearchPalette'))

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
      <SearchPalette open={open} onOpenChange={onOpenChange} landing={landing} onHelp={onHelp} />
    </Suspense>
  ) : null
}
