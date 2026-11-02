import { useEffect } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { otherDialogOpen, shortcutAllowed, singleKeysOn, type SingleKey } from '@/shared/lib/shortcuts'

export type ShortcutKeys = Partial<Record<SingleKey, () => void>>

export function useShortcuts(keys: ShortcutKeys) {
  const { me, authState } = useSession()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (authState === 'locked') return
      const run = keys[e.key as SingleKey]
      if (!run || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.defaultPrevented) return
      if (!singleKeysOn(me.id) || !shortcutAllowed(document.activeElement) || otherDialogOpen()) return
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [keys, me.id, authState])
}
