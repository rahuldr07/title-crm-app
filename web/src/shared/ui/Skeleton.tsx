import { Skeleton as Shimmer } from './primitives/skeleton'

export function Skeleton({
  width = '100%',
  height = 14,
  radius = 4,
  style,
}: {
  width?: number | string
  height?: number | string
  radius?: number
  style?: React.CSSProperties
}) {
  return <Shimmer aria-hidden="true" style={{ width, height, borderRadius: radius, ...style }} />
}

export function SkeletonValue({ width = 72 }: { width?: number }) {
  return <Skeleton width={width} height={26} radius={5} style={{ verticalAlign: '-4px' }} />
}

export function SkeletonRows({ rows = 6, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="flex flex-col gap-px" role="status" aria-live="polite" aria-label="Loading">
      {Array.from({ length: rows }, (_, r) => (
        <div
          key={r}
          className="grid grid-cols-[2fr_1fr_1fr_1fr] items-center gap-4 border-b border-hair px-3.5 py-[13px] last:border-b-0"
        >
          {Array.from({ length: cols }, (_, c) => (
            <Skeleton key={c} width={c === 0 ? '60%' : '40%'} />
          ))}
        </div>
      ))}
    </div>
  )
}
