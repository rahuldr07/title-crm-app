import { createStore, useStore } from '@/shared/lib/store'
import { MAX_WIDTH, MIN_WIDTH } from '@/shared/lib/tableGrid'

export type Density = 'comfortable' | 'compact'

export type PageSize = 25 | 50 | 100

type Shown = Record<string, boolean>

type Widths = Record<string, number>

interface SavedView {
  name: string
  search: Record<string, string>
}

interface TablePrefs {
  density: Density | undefined
  columns: Record<string, Shown>
  widths: Record<string, Widths>
  size: PageSize | undefined
  views: Record<string, SavedView[]>
}

const KEY = 'titlecrm.tables'

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

const goodWidth = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= MIN_WIDTH && x <= MAX_WIDTH

const readWidths = (x: unknown): Record<string, Widths> =>
  isRecord(x)
    ? Object.fromEntries(
        Object.entries(x).flatMap(([table, w]) =>
          isRecord(w) ? [[table, Object.fromEntries(Object.entries(w).filter((e): e is [string, number] => goodWidth(e[1])))]] : [],
        ),
      )
    : {}

const goodView = (x: unknown): x is SavedView =>
  isRecord(x) && typeof x.name === 'string' && isRecord(x.search) && Object.values(x.search).every((v) => typeof v === 'string')

const readViews = (x: unknown): Record<string, SavedView[]> =>
  isRecord(x) ? Object.fromEntries(Object.entries(x).flatMap(([who, list]) => (Array.isArray(list) ? [[who, list.filter(goodView)]] : []))) : {}

export const readPrefs = (raw: unknown): TablePrefs => {
  const read = isRecord(raw) ? raw : {}
  return {
    density: read.density === 'compact' || read.density === 'comfortable' ? read.density : undefined,
    columns: isRecord(read.columns) ? (read.columns as Record<string, Shown>) : {},
    widths: readWidths(read.widths),
    size: read.size === 25 || read.size === 50 || read.size === 100 ? read.size : undefined,
    views: readViews(read.views),
  }
}

function saved(): TablePrefs {
  try {
    return readPrefs(JSON.parse(localStorage.getItem(KEY) ?? 'null'))
  } catch {
    return readPrefs(null)
  }
}

const prefs = createStore<TablePrefs>(saved())

prefs.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs.get()))
  } catch {
    return
  }
})

export const useTablePrefs = () => useStore(prefs)

export const setDensity = (density: Density) => prefs.update((p) => ({ ...p, density }))

export const setShown = (table: string, shown: Shown) =>
  prefs.update((p) => ({ ...p, columns: { ...p.columns, [table]: shown } }))

export const setWidth = (table: string, col: string, px: number | undefined) =>
  prefs.update((p) => {
    const { [col]: _gone, ...rest } = p.widths[table] ?? {}
    return { ...p, widths: { ...p.widths, [table]: px === undefined ? rest : { ...rest, [col]: px } } }
  })

export const resetWidths = (table: string) =>
  prefs.update((p) => {
    const { [table]: _gone, ...rest } = p.widths
    return { ...p, widths: rest }
  })

export const setSize = (size: PageSize) => prefs.update((p) => ({ ...p, size }))

export const savedViews = (person: string): readonly SavedView[] => prefs.get().views[person] ?? []

export const saveView = (person: string, name: string, search: Record<string, string>) =>
  prefs.update((p) => ({ ...p, views: { ...p.views, [person]: [...(p.views[person] ?? []).filter((v) => v.name !== name), { name, search }] } }))


export const dropView = (person: string, name: string) =>
  prefs.update((p) => ({ ...p, views: { ...p.views, [person]: (p.views[person] ?? []).filter((v) => v.name !== name) } }))
