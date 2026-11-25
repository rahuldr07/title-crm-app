import { Card } from '@/shared/ui/Card'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Loading, Skeleton, SkeletonLines, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'

export function ReportLoading({
  titles,
  banner,
  detailLines = 1,
  lines,
  height,
}: {
  titles: string[]
  banner?: boolean
  detailLines?: number
  lines: number
  height: string
}) {
  return (
    <Loading>
      {banner ? <Skeleton className="mb-4 h-30 rounded-ctl" /> : null}
      <Kpis plain>
        {titles.map((title) => (
          <Kpi
            key={title}
            title={title}
            value={<SkeletonValue />}
            detail={Array.from({ length: detailLines }, (_, i) => (
              <SkeletonText key={i} className={i ? 'w-1/2' : 'w-4/5'} />
            ))}
          />
        ))}
      </Kpis>
      <Card padded top={18}>
        <SkeletonLines lines={lines} className={height} />
      </Card>
    </Loading>
  )
}
