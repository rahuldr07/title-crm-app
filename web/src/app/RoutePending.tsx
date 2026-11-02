import { Card } from '@/shared/ui/Card'
import { Loading, SkeletonLines, SkeletonText } from '@/shared/ui/Skeleton'

export function RoutePending() {
  return (
    <Loading>
      <div className="tf-pagehead">
        <div className="min-w-0">
          <SkeletonText className="w-60 text-h1" />
          <SkeletonText className="mt-1 w-96 max-w-full text-body" />
        </div>
      </div>
      <Card padded>
        <SkeletonLines lines={8} className="h-64" />
      </Card>
    </Loading>
  )
}
