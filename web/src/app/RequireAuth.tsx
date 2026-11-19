import { useEffect, type ReactNode } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Skeleton } from '@/shared/ui/Skeleton'
import { safeNext } from '@/shared/lib/nextPath'

const PUBLIC = new Set(['/platform', '/signin', '/invite', '/reset-password', '/recover', '/forgot-password'])

export function RequireAuth({ children }: { children: ReactNode }) {
  const { authState } = useSession()
  const navigate = useGo()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const search = useRouterState({ select: (s) => s.location.searchStr })
  const isPublic = PUBLIC.has(pathname)

  useEffect(() => {
    if (authState === 'anonymous' && !isPublic) {
      navigate({ to: '/signin', search: { next: safeNext(`${pathname}${search}`) ?? pathname }, replace: true })
    }
  }, [authState, isPublic, pathname, search, navigate])

  if (authState === 'loading') {
    return (
      <div className="boot" role="status" aria-live="polite">
        <Skeleton className="h-3 w-45 rounded-xs" />
        Opening your workspace…
      </div>
    )
  }

  if (authState === 'anonymous' && !isPublic) return null

  return <>{children}</>
}
