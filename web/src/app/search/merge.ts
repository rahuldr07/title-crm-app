import { totalOf, type Found, type FoundItem } from '@/domain/search/search'
import { withoutChip, type Chip, type Reading } from '@/domain/search/searchWords'
import { startsWord, strengthOf } from '@/shared/lib/words'
import type { PaletteGroup } from '@/shared/ui/Palette'

export interface Ranked extends PaletteGroup {
  strength: number
}

const CHIPS_TRIED = 3

export const WAIT_MS = 1500

const best = (items: readonly FoundItem[], typed: readonly string[]): number => Math.max(1, ...items.map((i) => strengthOf(i.label, typed)))

export function serverGroups(found: Found, typed: readonly string[], seeAll: { search: Record<string, string>; left: readonly Chip[] }): Ranked[] {
  const kinds: [string, { total: number; hits: FoundItem[] } | null][] = [
    ['People', found.people],
    ['Clients', found.clients],
    ['Counties', found.counties],
    ['Invoices', found.invoices],
  ]
  const orders = found.orders
  const rest = kinds.flatMap(([heading, g]) => (g && g.total ? [{ heading, total: g.total, items: g.hits, strength: best(g.hits, typed) }] : []))
  if (!orders || !orders.total) return rest
  const more = orders.total > orders.hits.length && !found.corrected.length
  const text = seeAll.left.length ? `See all in Orders, without ${seeAll.left.map((c) => c.label).join(', ')}` : `See all ${orders.total} in Orders`
  return [
    {
      heading: 'Orders',
      total: orders.total,
      items: orders.hits.map((h) => ({ key: h.key, label: h.title, hint: 'Order', sub: h.sub, why: h.why, pills: h.pills })),
      strength: Math.max(1, ...orders.hits.map((h) => h.strength)),
      ...(more ? { more: { key: `/orders?${new URLSearchParams(seeAll.search).toString()}`, label: text, hint: 'Orders' } } : {}),
    },
    ...rest,
  ]
}

const ordered = (groups: readonly Ranked[]): Ranked[] => groups.map((g, i) => ({ g, i })).sort((a, b) => b.g.strength - a.g.strength || a.i - b.i).map((x) => x.g)

export function arrange(local: readonly Ranked[], server: readonly Ranked[], moved: boolean, was: readonly string[]): Ranked[] {
  const all = [...server, ...local]
  if (!moved) return ordered(all)
  const place = (g: Ranked): number => was.indexOf(g.heading)
  const shown = all.filter((g) => place(g) >= 0).sort((a, b) => place(a) - place(b))
  return [...shown, ...ordered(all.filter((g) => place(g) < 0))]
}

export const dropsChips = (found: Found | null, chips: number, others: number): boolean => chips > 0 && found?.orders?.total === 0 && others > 0

export function leftover(typed: readonly string[], found: Found | null): string[] {
  if (!found) return []
  const texts = [found.orders?.hits.flatMap((h) => [h.title, h.sub, ...h.why.map((w) => w.value)]), ...[found.people, found.clients, found.counties, found.invoices].map((g) => g?.hits.flatMap((h) => [h.label, h.sub ?? '']))].flatMap((t) => t ?? [])
  return typed.filter((w) => !texts.some((t) => startsWord(t, w)))
}

export const holdsEnter = (rest: string, pending: boolean): boolean => pending && rest.replace(/\D/g, '').length >= 4

export const exactOf = (found: Found | null): string | null => found?.orders?.hits.find((h) => h.strength === 5)?.key ?? null

export const noneFound = (found: Found | null, local: number, pending: boolean): boolean => !pending && found !== null && local === 0 && totalOf(found) === 0

export const variants = (text: string, chips: readonly Chip[], readOf: (text: string) => Reading): { chip: Chip; read: Reading }[] =>
  chips.slice(0, CHIPS_TRIED).map((chip) => ({ chip, read: readOf(withoutChip(text, chip)) }))
