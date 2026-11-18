import { useRef, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useTeamOthers } from '@/domain/orders/useDesk'
import { useGo } from '@/shared/hooks/useGo'
import { Palette, type PaletteGroup } from '@/shared/ui/Palette'
import { useConfirm } from '@/shared/ui/Confirm'
import { PERSISTS } from '@/shared/lib/persisted'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { actionOf, paletteGroups, rememberPick, RESET_DEMO, searchScope, SHORTCUT_HELP, THEME } from './palette'
import { RESET_DEMO_CONFIRM } from './resetDemo'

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
  const { me, toggleTheme, account } = useSession()
  const navigate = useGo()
  const confirm = useConfirm()
  const helpNext = useRef(false)
  const resetNext = useRef(false)
  const who = { server: !!account, resettable: PERSISTS, switchable: DEMO_IDENTITY }
  const shown = useRef<PaletteGroup[]>([])
  const team = useTeamOthers()

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}, or pick an action`}
      groups={(search) => (shown.current = paletteGroups(me, search, who, team.length > 0))}
      onPick={(key) => {
        rememberPick(shown.current.flatMap((g) => g.items).find((i) => i.key === key))
        const action = actionOf(key)
        if (key === SHORTCUT_HELP) helpNext.current = true
        else if (key === RESET_DEMO) resetNext.current = true
        else if (key === THEME) toggleTheme()
        else if (action) navigate(action)
        else navigate({ to: key })
      }}
      onClosed={() => {
        if (resetNext.current) {
          resetNext.current = false
          confirm(RESET_DEMO_CONFIRM)
        }
        if (!helpNext.current) return
        helpNext.current = false
        onHelp()
      }}
      landing={landing}
    />
  )
}
