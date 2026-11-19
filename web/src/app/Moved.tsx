import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useParams, useRouterState, useSearch, type NavigateOptions } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { movedTo } from './redirects'

export function moved(path: string): () => ReactNode {
  return function Moved() {
    const { me } = useSession()
    const go = useGo()
    const search: Record<string, unknown> = useSearch({ strict: false })
    const params: Record<string, string> = useParams({ strict: false })
    const settled = useRouterState({ select: (s) => s.status === 'idle' })
    const sent = useRef(false)
    const target = movedTo(path, { search, params }, whoOf(me))
    useLayoutEffect(() => {
      if (sent.current || !settled) return
      sent.current = true
      go({ ...(target as NavigateOptions), replace: true })
    })
    return null
  }
}
