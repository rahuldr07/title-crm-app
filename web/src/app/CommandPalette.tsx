import { useEffect, useRef, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { otherDialogOpen } from '@/shared/lib/shortcuts'
import { Palette, type PaletteGroup } from '@/shared/ui/Palette'
import { isPaletteKey, paletteGroups, rememberPick, searchScope, SHORTCUT_HELP } from './palette'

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
  const { me } = useSession()
  const navigate = useGo()
  const helpNext = useRef(false)
  const shown = useRef<PaletteGroup[]>([])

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

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}`}
      groups={(search) => (shown.current = paletteGroups(me, search))}
      onPick={(to) => {
        rememberPick(shown.current.flatMap((g) => g.items).find((i) => i.key === to))
        if (to === SHORTCUT_HELP) helpNext.current = true
        else navigate({ to })
      }}
      onClosed={() => {
        if (!helpNext.current) return
        helpNext.current = false
        onHelp()
      }}
      landing={landing}
    />
  )
}
