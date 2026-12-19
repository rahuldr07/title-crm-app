import { useEffect, type ReactNode } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { Skeleton, SkeletonPage } from '@/shared/ui/Skeleton'
import { safeNext } from '@/shared/lib/nextPath'
import { useVariant } from '@/shared/lib/appearance'

const PUBLIC = new Set(['/platform', '/signin', '/invite', '/reset-password', '/recover', '/forgot-password'])

function SkeletonShell() {
  const round = useVariant() === 'reference' ? 'rounded-ctl' : 'rounded-full'
  return (
    <>
      <span role="status" className="sr-only">
        Opening your workspace…
      </span>
      <div aria-hidden="true" className="tf-app tf-skel-hold">
        <div className="tf-sidebar tf-sidebar--rail max-[820px]:hidden">
          <div className="tf-sidebar__brand">
            <Skeleton className="size-7.5 rounded-(--radius-ctl)" />
            <Skeleton className="h-4 w-24" />
          </div>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className={`h-(--nav-h) ${round}`} />
          ))}
        </div>
        <div className="tf-main">
          <div className="tf-topbar">
            <Skeleton className="h-(--ctl-h) w-full max-w-160 rounded-full" />
          </div>
          <div className="tf-column">
            <div className="tf-content">
              <SkeletonPage shape="list" bare />
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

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

  if (authState === 'loading') return isPublic ? null : <SkeletonShell />

  if (authState === 'anonymous' && !isPublic) return null

  return <>{children}</>
}
