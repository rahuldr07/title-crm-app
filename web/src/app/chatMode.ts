import { useEffect, useState } from 'react'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { OFF_CANVAS } from './drawer'

export type ChatMode = 'docked' | 'floating' | 'page'

const WIDE = '(min-width: 1536px)'
const PAGE_MIN = 880

const roomBeside = (main: HTMLElement): number => {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const chat = parseFloat(getComputedStyle(main).getPropertyValue('--chat-w')) || 25
  return main.clientWidth - (1 + chat + 0.5) * rem
}

export function useChatMode(main: HTMLElement | null): ChatMode {
  const phone = useMediaQuery(OFF_CANVAS)
  const wide = useMediaQuery(WIDE)
  const [fits, setFits] = useState(false)
  useEffect(() => {
    if (!wide || !main) return
    const measure = () => setFits(roomBeside(main) >= PAGE_MIN)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(main)
    return () => watch.disconnect()
  }, [main, wide])
  if (phone) return 'page'
  return wide && fits ? 'docked' : 'floating'
}
