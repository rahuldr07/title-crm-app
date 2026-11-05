import { useRef, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Palette, type PaletteGroup } from '@/shared/ui/Palette'
import { actionOf, paletteGroups, rememberPick, searchScope, SHORTCUT_HELP, THEME } from './palette'

export default function SearchPalette({
  open,
  onOpenChange,
  landing,
  onHelp,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  landing: RefObject<HTMLElement | null>
  onHelp: () => void
}) {
  const { me, toggleTheme } = useSession()
  const navigate = useGo()
  const helpNext = useRef(false)
  const shown = useRef<PaletteGroup[]>([])

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}, or pick an action`}
      groups={(search) => (shown.current = paletteGroups(me, search))}
      onPick={(key) => {
        rememberPick(shown.current.flatMap((g) => g.items).find((i) => i.key === key))
        const action = actionOf(key)
        if (key === SHORTCUT_HELP) helpNext.current = true
        else if (key === THEME) toggleTheme()
        else if (action) navigate(action)
        else navigate({ to: key })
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
