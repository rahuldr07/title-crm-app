import { ResponsiveContainer, Sankey, Tooltip, type SankeyNodeProps, type TooltipContentProps } from 'recharts'
import { IconButton } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { flowTitle } from './flowTitle'
import type { FlowRow } from './server/AssignFlow'

const OTHERS = 'Others'

const HUES = ['var(--hue-blue-solid)', 'var(--hue-teal-solid)', 'var(--hue-violet-solid)', 'var(--hue-amber-solid)', 'var(--hue-pink-solid)', 'var(--hue-green-solid)']

const QUIET = 'var(--placeholder)'

const COLUMNS = ['Clients', 'Teams', 'People'] as const

const KIND = ['Client', 'Team', 'Person'] as const

interface FlowNode {
  name: string
  column: 0 | 1 | 2
  colour: string
}

interface FlowLink {
  source: number
  target: number
  value: number
  stroke: string
  client: string
}

interface Ranked {
  key: string
  name: string
  n: number
}

const short = (name: string, at = 18) => (name.length > at ? `${name.slice(0, at - 1)}…` : name)

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function rank(rows: readonly FlowRow[], keyOf: (r: FlowRow) => string, nameOf: (r: FlowRow) => string, top: number): { list: Ranked[]; kept: ReadonlySet<string> } {
  const count = new Map<string, Ranked>()
  for (const r of rows) {
    const key = keyOf(r)
    const was = count.get(key)
    if (was) was.n += 1
    else count.set(key, { key, name: nameOf(r), n: 1 })
  }
  const ranked = [...count.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name))
  if (ranked.length <= top + 1) return { list: ranked, kept: new Set(ranked.map((r) => r.key)) }
  const kept = ranked.slice(0, top)
  const rest = ranked.slice(top).reduce((n, r) => n + r.n, 0)
  return { list: [...kept, { key: OTHERS, name: OTHERS, n: rest }], kept: new Set(kept.map((r) => r.key)) }
}

export function givenFlow(rows: readonly FlowRow[], all = false) {
  const clients = rank(rows, (r) => r.client, (r) => r.client, all ? Infinity : 6)
  const depts = rank(rows, (r) => r.dept, (r) => r.dept, all ? Infinity : 8)
  const people = rank(rows, (r) => r.personId, (r) => r.person, all ? Infinity : 8)
  const colour = new Map(clients.list.map((c, i) => [c.key, c.key === OTHERS ? QUIET : (HUES[i % HUES.length] ?? QUIET)]))
  const nodes: FlowNode[] = []
  const at = new Map<string, number>()
  const place = (column: FlowNode['column'], list: readonly Ranked[], tint: (key: string) => string) => {
    for (const r of list) {
      at.set(`${column}:${r.key}`, nodes.length)
      nodes.push({ name: r.name, column, colour: tint(r.key) })
    }
  }
  place(0, clients.list, (key) => colour.get(key) ?? QUIET)
  place(1, depts.list, () => 'var(--primary)')
  place(2, people.list, () => 'var(--ink2)')
  const links = new Map<string, FlowLink>()
  const add = (source: number | undefined, target: number | undefined, client: string) => {
    if (source === undefined || target === undefined) return
    const key = `${source}-${target}-${client}`
    const link = links.get(key) ?? { source, target, value: 0, stroke: colour.get(client) ?? QUIET, client }
    link.value += 1
    links.set(key, link)
  }
  for (const r of rows) {
    const client = clients.kept.has(r.client) ? r.client : OTHERS
    const dept = at.get(`1:${depts.kept.has(r.dept) ? r.dept : OTHERS}`)
    add(at.get(`0:${client}`), dept, client)
    add(dept, at.get(`2:${people.kept.has(r.personId) ? r.personId : OTHERS}`), client)
  }
  return { nodes, links: [...links.values()], columns: [clients.list, depts.list, people.list] as const, colour }
}

const isNode = (v: unknown): v is FlowNode & { value: number } => typeof v === 'object' && v !== null && 'column' in v && 'name' in v
const isLink = (v: unknown): v is { source: unknown; target: unknown; value: number; client: string } => typeof v === 'object' && v !== null && 'source' in v && 'target' in v && 'client' in v

function tipOf(item: unknown): { title: string; line: string; colour: string; value: number } | null {
  if (isLink(item) && isNode(item.source) && isNode(item.target)) {
    return {
      title: `${item.source.name} → ${item.target.name}`,
      line: item.source.column === 1 ? `For ${item.client}` : '',
      colour: item.source.column === 0 ? item.source.colour : item.target.colour,
      value: item.value,
    }
  }
  return isNode(item) ? { title: item.name, line: KIND[item.column], colour: item.colour, value: item.value } : null
}

function FlowTip({ active, payload, total }: Partial<TooltipContentProps> & { total: number }) {
  const tip = active ? tipOf(payload?.[0]?.payload) : null
  if (!tip) return null
  const { title, line, colour, value } = tip
  return (
    <div className="grid min-w-40 gap-1 rounded-ctl border border-border bg-card px-3 py-2 text-13 text-foreground shadow-float">
      <span className="flex items-center gap-2 font-semibold">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: colour }} />
        {title}
      </span>
      {line ? <span className="text-ink2">{line}</span> : null}
      <span className="font-mono tabular-nums">
        {plural(value, 'stage')}
        {total ? <span className="text-ink2"> · {Math.round((100 * value) / total)}%</span> : null}
      </span>
    </div>
  )
}

export function FlowBox({ x, y, width, height, payload }: SankeyNodeProps) {
  const node = isNode(payload) ? payload : null
  const column = node?.column ?? 0
  const left = column === 0
  const tx = left ? x - 8 : x + width + 8
  return (
    <g>
      <rect x={x} y={y} width={width} height={Math.max(height, 2)} rx={3} ry={3} fill={node?.colour ?? QUIET} />
      <text x={tx} y={y + height / 2} dy="0.35em" textAnchor={left ? 'end' : 'start'} fontSize={12} fill="var(--foreground)" stroke={column === 1 ? 'var(--card)' : 'none'} strokeWidth={column === 1 ? 4 : 0} paintOrder="stroke">
        {short(payload.name)}
        <tspan dx={6} fill="var(--ink2)" fontWeight={600}>
          {payload.value}
        </tspan>
      </text>
    </g>
  )
}

function NarrowColumn({ title, list, total, colourOf }: { title: string; list: readonly Ranked[]; total: number; colourOf: (key: string) => string }) {
  const top = list[0]?.n ?? 1
  return (
    <div className="grid content-start gap-1.5">
      <span className="text-xs font-semibold text-ink2">{title}</span>
      {list.slice(0, 5).map((r) => (
        <span key={r.key} className="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)_2rem] items-center gap-2 text-13">
          <span className="truncate">{r.name}</span>
          <span className="h-2 overflow-hidden rounded-full bg-surface2">
            <span className="block h-full rounded-full" style={{ width: `${(100 * r.n) / top}%`, background: colourOf(r.key) }} />
          </span>
          <span className="text-right font-mono tabular-nums">{r.n}</span>
        </span>
      ))}
      {list.length > 5 ? <span className="text-xs text-ink2">and {plural(list.length - 5, 'more')} · {plural(total, 'stage')} in all</span> : null}
    </div>
  )
}

export function GivenFlow({ rows, day, today, onEnlarge }: { rows: readonly FlowRow[]; day: string; today: string; onEnlarge?: () => void }) {
  const flow = givenFlow(rows)
  const [clients, depts, people] = flow.columns
  const tall = Math.max(clients.length, depts.length, people.length)
  const height = Math.max(220, tall * 34 + 24)
  const title = flowTitle(day, today)
  const sub = `${plural(rows.length, 'stage')} from ${plural(clients.length, 'client')} to ${plural(depts.length, 'team')} and ${plural(people.length, 'person', 'people')}`
  return (
    <figure className="mb-4 rounded-card border border-border bg-card p-4">
      <figcaption className="flex flex-wrap items-start justify-between gap-2">
        <span className="grid gap-0.5">
          <b className="text-sm font-semibold">{title}</b>
          <span className="text-13 text-ink2">{sub}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded-xs border border-border bg-surface2 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-ink2">Clients → teams → people</span>
          {onEnlarge ? (
            <IconButton size="icon" label="Enlarge chart" onClick={onEnlarge}>
              <Icon name="expand" size={20} />
            </IconButton>
          ) : null}
        </span>
      </figcaption>
      <div aria-hidden="true" className="mt-3 hidden sm:block">
        <div className="grid grid-cols-3 border-b border-border pb-1.5 text-xs font-semibold text-ink2">
          <span>{COLUMNS[0]}</span>
          <span className="text-center">{COLUMNS[1]}</span>
          <span className="text-right">{COLUMNS[2]}</span>
        </div>
        <div style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <Sankey
              data={flow}
              sort={false}
              nodeWidth={10}
              nodePadding={14}
              margin={{ top: 12, right: 160, bottom: 12, left: 160 }}
              link={{ strokeOpacity: 0.32 }}
              node={FlowBox}
              accessibilityLayer={false}
            >
              <Tooltip content={(props: TooltipContentProps) => <FlowTip {...props} total={rows.length} />} />
            </Sankey>
          </ResponsiveContainer>
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 grid gap-4 sm:hidden">
        <NarrowColumn title={COLUMNS[0]} list={clients} total={rows.length} colourOf={(key) => flow.colour.get(key) ?? QUIET} />
        <NarrowColumn title={COLUMNS[1]} list={depts} total={rows.length} colourOf={() => 'var(--primary)'} />
        <NarrowColumn title={COLUMNS[2]} list={people} total={rows.length} colourOf={() => 'var(--ink2)'} />
      </div>
    </figure>
  )
}
