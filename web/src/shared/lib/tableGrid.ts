export interface TableFeatures {
  select: boolean
  resize: boolean
  menu: boolean
  keys: boolean
  sizes: boolean
}

export const featuresOf = (given: Partial<TableFeatures> | undefined, paged: boolean): TableFeatures => {
  const on = { select: false, resize: true, menu: true, keys: true, sizes: paged, ...given }
  return { ...on, sizes: paged && on.sizes }
}

const run = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

export const pageList = (index: number, count: number, slots = 7): (number | 'gap')[] => {
  const last = count - 1
  const side = slots - 2
  const near = (slots - 5) / 2
  if (count <= slots) return run(0, last)
  if (index < side - 1) return [...run(0, side - 1), 'gap', last]
  if (index > last - side + 1) return [0, 'gap', ...run(last - side + 1, last)]
  return [0, 'gap', ...run(index - near, index + near), 'gap', last]
}

export const clampPage = (index: number, count: number, size: number): number =>
  Math.max(0, Math.min(index, Math.ceil(count / size) - 1))

export const MIN_WIDTH = 64
export const MAX_WIDTH = 640

export const clampWidth = (px: number) => Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, px)))

export const fitWidth = (widths: number[]) => (widths.length ? clampWidth(Math.max(...widths) + 24) : MIN_WIDTH)

export const rangeIds = (ids: string[], from: string, to: string): string[] => {
  const a = ids.indexOf(from)
  const b = ids.indexOf(to)
  if (a < 0 || b < 0) return [to]
  return ids.slice(Math.min(a, b), Math.max(a, b) + 1)
}

export const keepSelected = (selected: ReadonlySet<string>, ids: string[]) => new Set(ids.filter((id) => selected.has(id)))

const GRID_KEYS = new Set(['ArrowUp', 'ArrowDown', 'Home', 'End', ' ', 'Enter', 'Escape'])

export const isGridKey = (e: { key: string; target: unknown; currentTarget: unknown }) =>
  e.target === e.currentTarget && GRID_KEYS.has(e.key)

const flat = (x: string) => x.replace(/[\t\r\n]+/g, ' ')

export const cellText = (c: { v?: unknown; sort?: string | number | undefined; s?: unknown } | undefined): string => {
  if (!c) return ''
  if (typeof c.v === 'string' || typeof c.v === 'number') return flat(String(c.v))
  if (c.sort !== undefined) return flat(String(c.sort))
  return typeof c.s === 'string' ? flat(c.s) : ''
}

export const toTsv = (head: string[], rows: string[][]) => [head, ...rows].map((r) => r.join('\t')).join('\n')

export const leadClass = (numbered: boolean | undefined, select: boolean) =>
  numbered && select ? 'tf-table--lead2' : numbered || select ? 'tf-table--num' : undefined

export const frozenWidths = (ids: string[], px: number[], except: string): Record<string, number> =>
  Object.fromEntries(ids.flatMap((id, n) => (id === except || px[n] === undefined ? [] : [[id, clampWidth(px[n])]])))

export interface CardRole {
  pin?: 'end' | undefined
  card?: 'primary' | 'secondary' | 'hide' | undefined
}

export interface CardLayout {
  primary: number
  secondary: number[]
  actions: number
}

export function cardLayout(cols: readonly CardRole[], most = 3): CardLayout {
  const actions = cols.findIndex((c) => c.pin === 'end')
  const free = cols.map((_, i) => i).filter((i) => i !== actions && cols[i]?.card !== 'hide')
  const named = free.find((i) => cols[i]?.card === 'primary')
  const primary = named ?? free[0] ?? -1
  const chosen = free.filter((i) => i !== primary && cols[i]?.card === 'secondary')
  const secondary = chosen.length ? chosen : free.filter((i) => i !== primary).slice(0, most)
  return { primary, secondary, actions }
}

interface Sibling<T> {
  nextElementSibling: T | null
  parentElement: T | null
}

export function contentAfter<T extends Sibling<T>>(el: T, stop: (n: T) => boolean, shows: (n: T) => boolean): boolean {
  for (let n: T | null = el; n && !stop(n); n = n.parentElement) {
    for (let s = n.nextElementSibling; s; s = s.nextElementSibling) if (shows(s)) return true
  }
  return false
}
