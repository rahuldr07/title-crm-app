import type { ReactNode } from 'react'
import { Navigate, useParams, useSearch, type NavigateOptions } from '@tanstack/react-router'
import { useSession } from '@/domain/auth/SessionProvider'
import { whoOf } from '@/domain/auth/menu'
import { movedTo } from './redirects'

export function moved(path: string): () => ReactNode {
  return function Moved() {
    const { me } = useSession()
    const search: Record<string, unknown> = useSearch({ strict: false })
    const params: Record<string, string> = useParams({ strict: false })
    return <Navigate {...(movedTo(path, { search, params }, whoOf(me)) as NavigateOptions)} replace />
  }
}
