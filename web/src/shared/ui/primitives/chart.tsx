import type { ComponentProps } from 'react'
import { ResponsiveContainer, type TooltipContentProps } from 'recharts'
import { cn } from '@/shared/lib/cn'

export function ChartContainer({
  className,
  children,
  ...props
}: ComponentProps<'div'> & { children: ComponentProps<typeof ResponsiveContainer>['children'] }) {
  return (
    <div
      data-slot="chart"
      className={cn(
        'flex justify-center text-mini [&_.recharts-xAxis-tick-labels_text]:font-mono [&_text]:fill-ink',
        className,
      )}
      {...props}
    >
      <ResponsiveContainer>{children}</ResponsiveContainer>
    </div>
  )
}

export function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  formatter,
}: Partial<TooltipContentProps>) {
  if (!active || !payload?.length) return null
  return (
    <div className="grid min-w-32 gap-1.5 rounded-lg border border-hair bg-card px-2.5 py-1.5 text-mini text-ink shadow-sh1">
      <div className="font-semibold">{labelFormatter ? labelFormatter(label, payload) : label}</div>
      {payload.map((item, index) => (
        <div key={item.graphicalItemId} className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-[2px]" style={{ background: item.color }} />
          <span>{item.name}</span>
          <span className="ml-auto pl-2 font-mono tabular-nums">
            {formatter ? formatter(item.value, item.name, item, index, payload) : item.value}
          </span>
        </div>
      ))}
    </div>
  )
}
