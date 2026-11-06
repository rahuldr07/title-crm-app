import { createStore, type Store } from './store'
import { DEMO_IDENTITY } from './demo'

const PREFIX = 'titlecrm.demo.'

const VERSION = 1

type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

export interface Place {
  storage: Shelf
  events: { addEventListener(type: 'storage', fn: (e: StorageEvent) => void): void } | null
}

interface Keep<T> {
  skip?: (state: T) => boolean
  from?: unknown
}

let held = false

export const holdPersistence = (on: boolean): void => {
  held = on
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null

function replacer(this: Record<string, unknown>, k: string, v: unknown): unknown {
  const raw = this[k]
  if (raw instanceof Date) return { $date: raw.getTime() }
  if (raw instanceof Set) return { $set: [...raw] }
  if (raw instanceof Map) return { $map: [...raw] }
  return v
}

const reviver = (_: string, v: unknown): unknown => {
  if (!isObj(v) || Array.isArray(v)) return v
  const keys = Object.keys(v)
  if (keys.length !== 1) return v
  if ('$date' in v) return new Date(typeof v.$date === 'number' ? v.$date : NaN)
  if (Array.isArray(v.$set)) return new Set(v.$set)
  if (Array.isArray(v.$map)) return new Map(v.$map as [unknown, unknown][])
  return v
}

const encode = (x: unknown): string => JSON.stringify(x, replacer)

const hash = (s: string): string => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return `${(h >>> 0).toString(36)}.${s.length.toString(36)}`
}

const kind = (x: unknown): string =>
  x === null ? 'null' : x instanceof Date ? 'date' : x instanceof Set ? 'set' : x instanceof Map ? 'map' : Array.isArray(x) ? 'array' : typeof x

const template = (seed: unknown[]): unknown => {
  const kinds = new Set(seed.map(kind))
  return kinds.size === 1 ? seed[0] : undefined
}

function fits(seed: unknown, value: unknown, depth = 6): boolean {
  if (seed === undefined || seed === null) return true
  const k = kind(seed)
  if (value === null) return k !== 'array' && k !== 'object' && k !== 'set' && k !== 'map'
  if (kind(value) !== k) return false
  if (depth === 0) return true
  if (Array.isArray(seed) && Array.isArray(value)) {
    const t = template(seed)
    return t === undefined || value.every((v) => fits(t, v, depth - 1))
  }
  if (k === 'object' && isObj(seed) && isObj(value)) {
    return Object.keys(seed).every((key) => !(key in value) || fits(seed[key], value[key], depth - 1))
  }
  return true
}

const safe = <R>(fn: () => R): R | undefined => {
  try {
    return fn()
  } catch {
    return undefined
  }
}

export function keepIn<T>(store: Store<T>, key: string, initial: T, place: Place, keep: Keep<T> = {}): void {
  const name = PREFIX + key
  const source = 'from' in keep ? keep.from : initial
  let print: string | null = null
  const fingerprint = () => (print ??= hash(encode(source) ?? ''))
  const read = (raw: string | null | undefined): T | undefined => {
    if (!raw) return undefined
    const saved = safe(() => JSON.parse(raw, reviver) as unknown)
    if (!isObj(saved) || saved.v !== VERSION || saved.f !== fingerprint() || !('s' in saved)) return undefined
    return fits(initial, saved.s) ? (saved.s as T) : undefined
  }
  const back = read(safe(() => place.storage.getItem(name)))
  let applying = false
  const apply = (next: T) => {
    applying = true
    store.set(next)
    applying = false
  }
  if (back !== undefined) {
    store.set(back)
    queueMicrotask(() => apply(store.get()))
  }
  store.subscribe(() => {
    const state = store.get()
    if (applying || held || keep.skip?.(state)) return
    safe(() => place.storage.setItem(name, encode({ v: VERSION, f: fingerprint(), s: state })))
  })
  place.events?.addEventListener('storage', (e) => {
    if (e.key !== name && e.key !== null) return
    const next = e.key === null || e.newValue === null ? initial : read(e.newValue)
    if (next !== undefined) apply(next)
  })
}

const browser = (): Place | null =>
  safe(() => (typeof window !== 'undefined' && window.localStorage ? { storage: window.localStorage, events: window } : null)) ?? null

export const PERSISTS: boolean = DEMO_IDENTITY && import.meta.env.MODE !== 'test'

export function persistedStore<T>(key: string, initial: T, keep?: Keep<T>): Store<T> {
  const store = createStore(initial)
  const place = PERSISTS ? browser() : null
  if (place) keepIn(store, key, initial, place, keep)
  return store
}

export function clearDemo(storage: Shelf): void {
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX))
  for (const k of keys) storage.removeItem(k)
}

export function resetDemoData(): void {
  const place = browser()
  if (place) safe(() => clearDemo(place.storage))
  window.location.reload()
}
