import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { singleKeysOn } from '@/shared/lib/shortcuts'
import { tableKey } from '@/shared/lib/tableGrid'

const TYPING = 'input:not([type=checkbox]), textarea, select, [contenteditable]'

export function useTableKeys(x: {
  box: RefObject<HTMLDivElement | null>
  keysOn: boolean
  select: boolean
  picked: number
  keys: (e: KeyboardEvent<HTMLDivElement>) => void
  tick: (id: string, range: boolean) => void
  focused: () => string | undefined
  turn: ((way: 1 | -1) => void) | undefined
  more: (() => void) | undefined
  shown: number
  clear: () => void
}) {
  const { me } = useSession()
  const stack = useRef<HTMLDivElement>(null)
  const pending = useRef<string | null>(null)
  useEffect(() => {
    const id = pending.current
    pending.current = null
    const row = id ? x.box.current?.querySelector(`tr[data-row-id="${CSS.escape(id)}"]`) : null
    ;(row?.nextElementSibling as HTMLElement | null)?.focus()
  }, [x.shown, x.box])
  const onBox = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!x.box.current?.contains(e.target as Node)) return
    const typing = (e.target as Element).closest(TYPING)
    const way = typing || e.repeat || !singleKeysOn(me.id) ? undefined : tableKey(e)
    if (!x.keysOn || typing) return x.keys(e)
    const row = (e.target as Element).closest('tr[data-row-id]')
    if (row && row === e.target && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const down = e.key === 'ArrowDown'
      let next = down ? row.nextElementSibling : row.previousElementSibling
      while (next && !next.matches('tr[data-row-id]')) next = down ? next.nextElementSibling : next.previousElementSibling
      if (!next && down && x.more) {
        pending.current = row.getAttribute('data-row-id')
        x.more()
      }
      ;(next as HTMLElement | null)?.focus()
      e.preventDefault()
      return
    }
    if (way === 'toggle' && x.select) {
      const id = (e.target as Element).closest('[data-row-id]')?.getAttribute('data-row-id') ?? x.focused()
      if (!id) return
      x.tick(id, false)
    } else if ((way === 'prev' || way === 'next') && x.turn) x.turn(way === 'next' ? 1 : -1)
    else return x.keys(e)
    e.preventDefault()
  }
  const onStack = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Escape' || !x.picked || (e.target as Element).closest(TYPING) || !stack.current?.contains(e.target as Node)) return
    x.clear()
    e.preventDefault()
  }
  return { stack, onBox, onStack }
}
