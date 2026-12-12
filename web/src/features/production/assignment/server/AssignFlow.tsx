import { ResponsiveContainer, Sankey, type SankeyNodeProps } from 'recharts'

export interface FlowRow {
  client: string
  dept: string
  personId: string
  person: string
}

const OTHERS = 'Others'

const short = (name: string) => (name.length > 20 ? `${name.slice(0, 19)}…` : name)

function keep(names: readonly string[], n: number): ReadonlySet<string> {
  const count = new Map<string, number>()
  for (const name of names) count.set(name, (count.get(name) ?? 0) + 1)
  const ranked = [...count].sort((a, b) => b[1] - a[1])
  return new Set(ranked.length > n + 1 ? ranked.slice(0, n).map(([name]) => name) : ranked.map(([name]) => name))
}

export function flowOf(rows: readonly FlowRow[], all = false) {
  const clients = keep(rows.map((r) => r.client), all ? Infinity : 6)
  const people = keep(rows.map((r) => r.personId), all ? Infinity : 8)
  const nodes: { name: string }[] = []
  const at = new Map<string, number>()
  const node = (column: string, id: string, name = id): number => {
    const key = `${column}:${id}`
    const was = at.get(key)
    if (was !== undefined) return was
    at.set(key, nodes.length)
    nodes.push({ name })
    return nodes.length - 1
  }
  const links = new Map<string, { source: number; target: number; value: number }>()
  const add = (source: number, target: number) => {
    const key = `${source}-${target}`
    const link = links.get(key) ?? { source, target, value: 0 }
    link.value += 1
    links.set(key, link)
  }
  for (const r of rows) {
    const dept = node('d', r.dept)
    add(node('c', clients.has(r.client) ? r.client : OTHERS), dept)
    add(dept, people.has(r.personId) ? node('p', r.personId, r.person) : node('p', OTHERS))
  }
  return { nodes, links: [...links.values()] }
}

export function FlowNode({ x, y, width, height, payload }: SankeyNodeProps) {
  const left = payload.depth === 0
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} fill="var(--primary)" />
      <text x={left ? x - 6 : x + width + 6} y={y + height / 2} dy="0.35em" textAnchor={left ? 'end' : 'start'} fontSize={12} fill="var(--foreground)">
        {short(payload.name)} <tspan fill="var(--ink2)">{payload.value}</tspan>
      </text>
    </g>
  )
}

export function AssignFlow({ rows }: { rows: readonly FlowRow[] }) {
  return (
    <div aria-hidden="true" className="mb-3 hidden h-56 sm:block">
      <ResponsiveContainer width="100%" height="100%">
        <Sankey data={flowOf(rows)} sort={false} nodeWidth={8} nodePadding={10} margin={{ top: 8, right: 170, bottom: 8, left: 170 }} link={{ stroke: 'var(--primary)', strokeOpacity: 0.2 }} node={FlowNode} />
      </ResponsiveContainer>
    </div>
  )
}
