import { useRef, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useGo } from '@/shared/hooks/useGo'
import { Palette, type PaletteGroup } from '@/shared/ui/Palette'
import { useConfirm } from '@/shared/ui/Confirm'
import { PERSISTS } from '@/shared/lib/persisted'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { actionOf, paletteGroups, rememberPick, RESET_DEMO, SHORTCUT_HELP } from './palette'
import { searchScope } from './paletteKey'
import { RESET_DEMO_CONFIRM } from './resetDemo'
import { useOrderHits } from './useOrderHits'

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
  const { me, account } = useSession()
  const navigate = useGo()
  const confirm = useConfirm()
  const helpNext = useRef(false)
  const resetNext = useRef(false)
  const who = { server: !!account, resettable: PERSISTS, switchable: DEMO_IDENTITY }
  const shown = useRef<PaletteGroup[]>([])

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}, or pick an action`}
      useExtra={useOrderHits}
      groups={(search) => (shown.current = paletteGroups(me, search, who))}
      onPick={(key) => {
        rememberPick(shown.current.flatMap((g) => g.items).find((i) => i.key === key) ?? (key.startsWith('/orders/') ? { key, label: key.slice('/orders/'.length), hint: 'Order' } : undefined))
        const action = actionOf(key)
        if (key === SHORTCUT_HELP) helpNext.current = true
        else if (key === RESET_DEMO) resetNext.current = true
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
