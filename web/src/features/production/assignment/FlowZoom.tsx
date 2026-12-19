import { useState } from 'react'
import { Sankey } from 'recharts'
import { Pill } from '@/shared/ui/Button'
import { FlowBox, givenFlow } from './GivenFlow'
import { PanZoom } from './PanZoom'
import { flowOf, FlowNode, type FlowRow } from './server/AssignFlow'

const WIDTH = 1400

const HEAD = 28

const tall = (n: number) => Math.max(520, n * 30 + 40)

const distinct = (rows: readonly FlowRow[], key: (r: FlowRow) => string, cap: number | null) => {
  const n = new Set(rows.map(key)).size
  return cap === null || n <= cap + 1 ? n : cap + 1
}

function originalBig({ rows, all }: { rows: readonly FlowRow[]; all: boolean }) {
  const height = tall(Math.max(distinct(rows, (r) => r.client, all ? null : 6), distinct(rows, (r) => r.dept, null), distinct(rows, (r) => r.personId, all ? null : 8)))
  return { height, chart: <Sankey width={WIDTH} height={height} data={flowOf(rows, all)} sort={false} nodeWidth={8} nodePadding={10} margin={{ top: 8, right: 200, bottom: 8, left: 200 }} link={{ stroke: 'var(--primary)', strokeOpacity: 0.2 }} node={FlowNode} /> }
}

function referenceBig({ rows, all }: { rows: readonly FlowRow[]; all: boolean }) {
  const flow = givenFlow(rows, all)
  const height = tall(Math.max(...flow.columns.map((c) => c.length)))
  return {
    height: height + HEAD,
    chart: (
      <>
        <div className="grid grid-cols-3 border-b border-border px-4 pb-1.5 text-xs font-semibold text-ink2" style={{ height: HEAD }}>
          <span>Clients</span>
          <span className="text-center">Teams</span>
          <span className="text-right">People</span>
        </div>
        <Sankey width={WIDTH} height={height} data={flow} sort={false} nodeWidth={10} nodePadding={14} margin={{ top: 12, right: 200, bottom: 12, left: 200 }} link={{ strokeOpacity: 0.32 }} node={FlowBox} accessibilityLayer={false} />
      </>
    ),
  }
}

export function FlowZoom({ rows, reference, label }: { rows: readonly FlowRow[]; reference: boolean; label: string }) {
  const [all, setAll] = useState(true)
  const big = reference ? referenceBig({ rows, all }) : originalBig({ rows, all })
  return (
    <PanZoom
      width={WIDTH}
      height={big.height}
      label={label}
      tools={
        <Pill on={all} onClick={() => setAll(!all)}>
          Show everyone
        </Pill>
      }
    >
      {big.chart}
    </PanZoom>
  )
}
