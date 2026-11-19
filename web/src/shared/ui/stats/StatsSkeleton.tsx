import { Card, CardBody } from '@/shared/ui/Card'
import { Loading, Skeleton, SkeletonLines } from '@/shared/ui/Skeleton'

export function StatsSkeleton() {
  return (
    <Loading>
      <div className="tf-kpis">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-24 rounded-card" />
        ))}
      </div>
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-(--stack) min-[1081px]:grid-cols-2">
        <Card>
          <CardBody>
            <SkeletonLines lines={4} className="h-40" />
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <Skeleton className="h-40 rounded-xs" />
          </CardBody>
        </Card>
      </div>
      <Card top={16}>
        <CardBody>
          <SkeletonLines lines={8} className="h-64" />
        </CardBody>
      </Card>
    </Loading>
  )
}
