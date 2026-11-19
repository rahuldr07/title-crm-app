import { useRouterState } from '@tanstack/react-router'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { itemAt } from '@/shared/lib/navMenu'
import { Card } from '@/shared/ui/Card'
import { Loading, SkeletonLines, SkeletonText } from '@/shared/ui/Skeleton'

export function RoutePending() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  useTitlePart('page', itemAt(pathname)?.label)
  useTitlePart('tab', undefined)
  return (
    <Loading>
      <div className="tf-pagehead">
        <div className="min-w-0">
          <SkeletonText className="w-60 text-page" />
          <SkeletonText className="mt-1 w-96 max-w-full text-sm" />
        </div>
      </div>
      <Card padded>
        <SkeletonLines lines={8} className="h-64" />
      </Card>
    </Loading>
  )
}
