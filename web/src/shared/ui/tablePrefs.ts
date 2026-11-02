import { createStore, useStore } from '@/shared/lib/store'

export type Density = 'comfortable' | 'compact'

type Shown = Record<string, boolean>

interface TablePrefs {
  density: Density | undefined
  columns: Record<string, Shown>
}

const KEY = 'titlecrm.tables'

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

function saved(): TablePrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    const read = isRecord(raw) ? raw : {}
    return {
      density: read.density === 'compact' || read.density === 'comfortable' ? read.density : undefined,
      columns: isRecord(read.columns) ? (read.columns as Record<string, Shown>) : {},
    }
  } catch {
    return { density: undefined, columns: {} }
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
