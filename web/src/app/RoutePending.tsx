import { useRouterState } from '@tanstack/react-router'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { itemAt, shapeAt } from '@/shared/lib/navMenu'
import { SkeletonPage } from '@/shared/ui/Skeleton'

export function RoutePending() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  useTitlePart('page', itemAt(pathname)?.label)
  useTitlePart('tab', undefined)
  return <SkeletonPage shape={shapeAt(pathname)} />
}
