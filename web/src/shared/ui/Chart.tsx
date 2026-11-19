import { CartesianGrid, Line, LineChart as Lines, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltipContent } from './primitives/chart'

export interface ChartPoint {
  tick: string
  value: number | null
  heading: string
  text: string
}

const axisLine = { stroke: 'var(--foreground)', strokeOpacity: 0.4 }
const pointOf = (item: { payload?: unknown } | undefined) => item?.payload as ChartPoint | undefined

export function LineChart({
  label,
  points,
  max,
  xLabel,
  yLabel,
}: {
  label: string
  points: ChartPoint[]
  max: number
  xLabel: string
  yLabel: string
}) {
  return (
    <ChartContainer className="h-[178px]">
      <Lines
        data={points}
        role="img"
        aria-label={label}
        accessibilityLayer
        margin={{ top: 14, right: 16, bottom: 0, left: 0 }}
      >
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis
          dataKey="tick"
          height={56}
          tickLine={false}
          axisLine={axisLine}
          tickMargin={4}
          interval="preserveEnd"
          minTickGap={40}
          label={{ value: xLabel, position: 'insideBottom', offset: 12 }}
        />
        <YAxis
          domain={[0, max]}
          ticks={Array.from({ length: max + 1 }, (_, i) => i)}
          interval={0}
          width={44}
          tickLine={false}
          axisLine={axisLine}
          label={{ value: yLabel, angle: -90, position: 'insideLeft', offset: 9, textAnchor: 'middle' }}
        />
        <Tooltip
          cursor={{ stroke: 'var(--border)' }}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) => pointOf(payload[0])?.heading}
              formatter={(_, __, item) => pointOf(item)?.text}
            />
          }
        />
        <Line
          dataKey="value"
          name={yLabel}
          stroke="color-mix(in srgb, var(--primary) 88%, var(--foreground))"
          strokeWidth={2}
          dot={{ r: 4, fill: 'color-mix(in srgb, var(--primary) 88%, var(--foreground))', strokeWidth: 0 }}
          activeDot={{ r: 5, fill: 'color-mix(in srgb, var(--primary) 88%, var(--foreground))', strokeWidth: 0 }}
        />
      </Lines>
    </ChartContainer>
  )
}
