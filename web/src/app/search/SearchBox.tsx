import { useRef, useState, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { remember } from '@/domain/search/recents'
import { useGo } from '@/shared/hooks/useGo'
import { Palette } from '@/shared/ui/Palette'
import { useConfirm } from '@/shared/ui/Confirm'
import { PERSISTS } from '@/shared/lib/persisted'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { actionOf, paletteGroups, rememberPick, RESET_DEMO, SHORTCUT_HELP } from '@/app/palette'
import { searchScope } from '@/app/paletteKey'
import { RESET_DEMO_CONFIRM } from '@/app/resetDemo'
import { useOrderHits } from '@/app/useOrderHits'
import { viewOf } from './view'

export default function SearchBox({ open, onOpenChange, landing, onHelp }: { open: boolean; onOpenChange: (open: boolean) => void; landing: RefObject<HTMLElement | null>; onHelp: () => void }) {
  const { me, account } = useSession()
  const navigate = useGo()
  const confirm = useConfirm()
  const helpNext = useRef(false)
  const resetNext = useRef(false)
  const [search, setSearch] = useState('')
  const who = {
    server: !!account,
    resettable: PERSISTS,
    switchable: DEMO_IDENTITY,
  }
  const shown = paletteGroups(me, search, who)
  const extra = useOrderHits(search)

  return (
    <Palette
      open={open}
      onOpenChange={onOpenChange}
      title="Search"
      label={`Search ${searchScope(me)}`}
      placeholder={`Search ${searchScope(me)}, or pick an action`}
      search={search}
      onSearch={setSearch}
      view={viewOf(shown, extra, search)}
      onPick={(key) => {
        const group = [...shown, ...extra].find((g) => g.items.some((i) => i.key === key))
        const item = group?.items.find((i) => i.key === key) ?? (key.startsWith('/orders/') ? { key, label: key.slice('/orders/'.length), hint: 'Order' } : undefined)
        rememberPick(item)
        const isOrder = key.startsWith('/orders/') && (!group || group.heading.startsWith('Orders') || group.heading === 'Recent')
        if (me && item && (isOrder || group?.heading === 'Pages')) remember(me.id, { key, label: isOrder ? key.slice('/orders/'.length) : item.label })
        const action = actionOf(key)
        if (key === SHORTCUT_HELP) helpNext.current = true
        else if (key === RESET_DEMO) resetNext.current = true
        else if (action) navigate(action)
        else navigate({ to: key })
      }}
      onClosed={() => {
        setSearch('')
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
