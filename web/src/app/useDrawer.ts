import { useEffect, useRef } from 'react'
import { useSession } from '@/domain/auth/SessionProvider'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { drawerOf, OFF_CANVAS } from './drawer'

export function useDrawer() {
  const { navOpen, setNavOpen } = useSession()
  const offCanvas = useMediaQuery(OFF_CANVAS)
  const burger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!offCanvas && navOpen) setNavOpen(false)
  }, [offCanvas, navOpen, setNavOpen])

  return { drawer: drawerOf(offCanvas, navOpen), burger, setOpen: setNavOpen }
}
