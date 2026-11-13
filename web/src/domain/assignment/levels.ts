import { LEVELS } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { currentStaff, useStaff, findPerson } from '@/domain/people/roster'
import { makeCoverage } from './qualification'
import { refusal, type Actor, type Saved } from '@/domain/auth/permissions'
import type { Level, Person } from '@/data/types'

type Counted = Level & { counties: Record<string, string[]> }

interface LevelBook {
  levels: Level[]
  moved: Record<string, string | null>
  selected: string | null
}

export type CovKey = 'allproducts' | 'noproducts' | 'product'

export type Coverage = ReturnType<typeof makeCoverage>

const clone = (l: Level): Counted => ({
  ...l,
  states: l.states === 'all' ? 'all' : [...l.states],
  products: l.products === 'all' ? 'all' : [...l.products],
  counties: Object.fromEntries(Object.entries(l.counties ?? {}).map(([k, v]) => [k, [...v]])),
})

const store = persistedStore<LevelBook>('levels', { levels: LEVELS.map(clone), moved: {}, selected: LEVELS[0]?.id ?? null })

const levelIdIn =
  (book: LevelBook, staff: Person[]) =>
  (id: string): string | null =>
    id in book.moved ? (book.moved[id] ?? null) : (findPerson(staff, id)?.lvl ?? null)

const personLevelOf = (id: string): string | null => levelIdIn(store.get(), currentStaff())(id)

let memo: { book: LevelBook; staff: Person[]; cov: Coverage } | null = null

export function currentCoverage(): Coverage {
  const book = store.get()
  const staff = currentStaff()
  if (!memo || memo.book !== book || memo.staff !== staff) {
    memo = { book, staff, cov: makeCoverage(book.levels, levelIdIn(book, staff), staff) }
  }
  return memo.cov
}

export const coversProduct = (id: string, pr: string): boolean => currentCoverage().coversProduct(id, pr)

const LEVEL_EDITOR = 'assign'

const levelRefusal = (actor: Actor) => refusal(actor, LEVEL_EDITOR, 'Changing a level or who is on it')

const edit = (lid: string, fn: (l: Counted) => void) =>
  store.update((b) => ({
    ...b,
    levels: b.levels.map((l) => {
      if (l.id !== lid) return l
      const next = clone(l)
      fn(next)
      return next
    }),
  }))

function setCov(actor: Actor, lid: string, k: CovKey, v?: string): string | null {
  const refused = levelRefusal(actor)
  if (refused) return refused
  edit(lid, (l) => {
    if (k === 'allproducts') l.products = 'all'
    if (k === 'noproducts') l.products = []
    if (k === 'product' && v) {
      if (l.products === 'all') l.products = PRODUCTS.map((x) => x.id)
      l.products = l.products.includes(v) ? l.products.filter((x) => x !== v) : [...l.products, v]
      if (l.products.length === PRODUCTS.length) l.products = 'all'
    }
  })
  return null
}

function setPersonLevel(actor: Actor, id: string, lid: string): string | null {
  const refused = levelRefusal(actor)
  if (refused) return refused
  store.update((b) => ({ ...b, moved: { ...b.moved, [id]: lid || null } }))
  return null
}

function selectLevel(id: string): void {
  store.update((b) => ({ ...b, selected: id }))
}

export const currentLevels = (): Level[] => store.get().levels

export function addLevel(actor: Actor, name: string): Saved {
  const refused = levelRefusal(actor)
  if (refused) return { id: null, refused }
  const { levels } = store.get()
  const n = name.trim()
  if (!n) return { id: null, refused: 'Name the level first.' }
  if (levels.some((l) => l.n.toLowerCase() === n.toLowerCase())) return { id: null, refused: `A level called ${n} already exists.` }
  let i = levels.length + 1
  while (levels.some((l) => l.id === `lv${i}`)) i++
  const id = `lv${i}`
  store.update((b) => ({
    ...b,
    levels: [...b.levels, { id, n, note: '', states: 'all', counties: {}, products: [] }],
    selected: id,
  }))
  return { id, refused: null }
}

function renameLevel(actor: Actor, lid: string, v: string): string | null {
  const refused = levelRefusal(actor)
  if (refused) return refused
  const n = v.trim()
  if (n) edit(lid, (l) => void (l.n = n))
  return null
}

function setLevelNote(actor: Actor, lid: string, v: string): string | null {
  const refused = levelRefusal(actor)
  if (refused) return refused
  edit(lid, (l) => void (l.note = v.trim()))
  return null
}

function removeLevel(
  actor: Actor,
  lid: string,
): { ok: true } | { ok: false; held: Person[]; refused: string | null } {
  const refused = levelRefusal(actor)
  if (refused) return { ok: false, held: [], refused }
  const held = currentCoverage().onLevel(lid)
  if (held.length) return { ok: false, held, refused: null }
  store.update((b) => {
    const levels = b.levels.filter((l) => l.id !== lid)
    return { ...b, levels, selected: b.selected === lid ? (levels[0]?.id ?? null) : b.selected }
  })
  return { ok: true }
}

export function useLevels(me: Actor) {
  const book = useStore(store)
  useStaff()
  return {
    ...currentCoverage(),
    levels: book.levels,
    selected: book.selected,
    personLevel: personLevelOf,
    select: selectLevel,
    readOnly: levelRefusal(me),
    setCov: (lid: string, k: CovKey, v?: string) => setCov(me, lid, k, v),
    setPersonLevel: (id: string, lid: string) => setPersonLevel(me, id, lid),
    addLevel: (name: string) => addLevel(me, name),
    rename: (lid: string, v: string) => renameLevel(me, lid, v),
    setNote: (lid: string, v: string) => setLevelNote(me, lid, v),
    remove: (lid: string) => removeLevel(me, lid),
  }
}
