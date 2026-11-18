export interface Move {
  id: string
  to: string
  index: number
}

export type Lanes = Record<string, string[]>

export function lanesOf<T>(items: readonly T[], keys: readonly string[], idOf: (t: T) => string, laneOf: (t: T) => string): Lanes {
  const lanes: Lanes = Object.fromEntries(keys.map((k) => [k, [] as string[]]))
  for (const t of items) lanes[laneOf(t)]?.push(idOf(t))
  return lanes
}

export const laneHolding = (lanes: Lanes, id: string): string | null =>
  Object.keys(lanes).find((k) => k === id || lanes[k]?.includes(id)) ?? null

export function applyMove(lanes: Lanes, move: Move | null): Lanes {
  if (!move) return lanes
  const from = laneHolding(lanes, move.id)
  if (!from || !(move.to in lanes)) return lanes
  const next: Lanes = { ...lanes, [from]: (lanes[from] ?? []).filter((x) => x !== move.id) }
  const target = [...(next[move.to] ?? [])]
  target.splice(Math.max(0, Math.min(move.index, target.length)), 0, move.id)
  next[move.to] = target
  return next
}

export function dropTarget(lanes: Lanes, active: string, over: string | null): Move | null {
  if (!over) return null
  const to = laneHolding(lanes, over)
  if (!to) return null
  const ids = lanes[to] ?? []
  if (over === to) return { id: active, to, index: ids.filter((x) => x !== active).length }
  return { id: active, to, index: ids.indexOf(over) }
}

export const isNoMove = (lanes: Lanes, move: Move): boolean => {
  const from = laneHolding(lanes, move.id)
  return from === move.to && (lanes[from]?.indexOf(move.id) ?? -1) === move.index
}

export function guardMove(refuse: string | null | undefined, same: boolean): string | null {
  if (same) return null
  return refuse ?? null
}

export const place = (index: number, count: number) => `position ${index + 1} of ${count}`

export function keepOrder(fresh: Lanes, local: Lanes | null): Lanes {
  if (!local) return fresh
  return Object.fromEntries(
    Object.entries(fresh).map(([k, ids]) => {
      const before = (local[k] ?? []).filter((id) => ids.includes(id))
      return [k, [...before, ...ids.filter((id) => !before.includes(id))]]
    }),
  )
}

export const applyMoves = (lanes: Lanes, moves: readonly Move[]): Lanes => moves.reduce(applyMove, lanes)

export type Pending = Record<string, Move>

export const withMove = (pending: Pending, move: Move): Pending => ({ ...pending, [move.id]: move })

export const withoutMove = (pending: Pending, id: string): Pending => Object.fromEntries(Object.entries(pending).filter(([k]) => k !== id))

export const HANDLED = { handled: true } as const

type Said = string | null | void

export type Undo = () => Said | Promise<Said>

type Ask<N> = { ask: N | ((close: () => void) => N) }

export type MoveResult<N = never> = Said | typeof HANDLED | { undo: Undo | null } | Ask<N>

export type Outcome<N = never> = { refused: string } | typeof HANDLED | { undo: Undo | null } | Ask<N>

export function outcomeOf<N = never>(said: MoveResult<N>): Outcome<N> {
  if (typeof said === 'string') return { refused: said }
  if (said && 'handled' in said) return HANDLED
  if (said && 'ask' in said) return { ask: said.ask }
  return { undo: said?.undo ?? null }
}

export const laneAt = (scrollLeft: number, step: number, count: number) =>
  step > 0 && count > 0 ? Math.max(0, Math.min(count - 1, Math.round(scrollLeft / step))) : 0

export interface BoardLane {
  key: string
  label: string
  tone?: 'waiting'
  columns: readonly string[]
}

export const laneOf = (column: string, lanes: readonly BoardLane[]): string | null => lanes.find((l) => l.columns.includes(column))?.key ?? null

export function lanesShown<C extends { key: string }>(columns: readonly C[], lanes: readonly BoardLane[] | undefined): { lane: BoardLane | null; columns: readonly C[] }[] {
  if (!lanes) return [{ lane: null, columns }]
  return lanes
    .map((lane) => ({ lane, columns: lane.columns.flatMap((key) => columns.filter((c) => c.key === key)) }))
    .filter((l) => l.columns.length > 0)
}
