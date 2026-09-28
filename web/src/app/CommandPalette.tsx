import { useEffect, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Palette } from '@/shared/ui/Palette'
import { isPaletteKey, otherDialogOpen, paletteGroups, searchScope } from './palette'

export function CommandPalette({
  open,
  onOpenChange,
  landing,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  landing: RefObject<HTMLElement | null>
}) {
  const { me } = useSession()
  const navigate = useGo()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteKey(e)) return
      e.preventDefault()
      if (e.repeat || (!open && otherDialogOpen())) return
      onOpenChange(!open)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onOpenChange])

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}`}
      groups={(search) => paletteGroups(me, search)}
      onPick={(to) => navigate({ to })}
      landing={landing}
    />
  )
}
