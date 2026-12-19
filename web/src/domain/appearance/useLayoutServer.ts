import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { setAppearance, useVariant, type UiVariant } from '@/shared/lib/appearance'
import { changeLayout, fetchLayout } from './appearance.api'

export function useLayoutServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const ui = useVariant()
  const known = useRef<UiVariant | null>(null)
  const last = useRef<UiVariant>(ui)
  const saved = useQuery({
    queryKey: ['appearance', account?.account_id, account?.tenant_id],
    queryFn: fetchLayout,
    enabled: on,
    retry: false,
    staleTime: Infinity,
  })
  const settled = on && !saved.isPending
  const data = saved.data

  useEffect(() => {
    if (!on) known.current = null
  }, [on])

  useEffect(() => {
    if (!data) return
    known.current = data.chosen ? data.layout : null
    if (data.chosen) setAppearance({ ui: data.layout })
  }, [data])

  useEffect(() => {
    const moved = last.current !== ui
    last.current = ui
    if (!moved || !settled || saved.isError || known.current === ui) return
    known.current = ui
    changeLayout(ui).catch(() => {
      known.current = null
    })
  }, [settled, saved.isError, ui])
}
