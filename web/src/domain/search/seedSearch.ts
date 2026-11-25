import type { Client, Lead, Person } from '@/data/types'
import { usd } from '@/domain/clients/clients.map'
import { currentClients } from '@/domain/company/clients'
import { currentCounties } from '@/domain/counties/counties'
import { invoicesNow } from '@/domain/invoices/invoices'
import { currentLeads } from '@/domain/leads/leads'
import { onLeaveOn } from '@/domain/leave/leave'
import { currentStaff } from '@/domain/people/roster'
import { bare, closest, startsWord, words } from '@/shared/lib/words'
import type { Found, FoundItem, SeedScope } from './search'
import { searchWords } from './seedMatch'
import { seedOrders, type OrderRow } from './seedOrders'
import type { Reading } from './searchWords'

const LIMIT = 5
const FEWEST_LETTERS = 4

interface Row {
  item: FoundItem
  texts: string[]
}

interface Pass {
  orders: OrderRow[]
  people: Row[] | null
  clients: Row[] | null
  prospects: Row[] | null
  counties: Row[]
  invoices: Row[] | null
}

const near = (text: string | undefined, word: string, fuzzy: boolean): boolean => !!text && (fuzzy ? closest(word, [text]) !== null : startsWord(text, word))

const every = (ws: readonly string[], holds: (word: string) => boolean): boolean => ws.length > 0 && ws.every(holds)

const clientHolds = (c: Client, word: string, fuzzy: boolean): boolean => near(c.n, word, fuzzy) || bare(c.dn).startsWith(bare(word))

const peopleOf = (ws: readonly string[], fuzzy: boolean, scope: SeedScope, at: Date): Row[] =>
  currentStaff()
    .filter((p) => p.active !== false && scope.person(p.id) && every(ws, (w) => near(p.n, w, fuzzy)))
    .map((p) => ({ item: { key: `/people/${p.id}`, label: p.n, hint: 'Person', sub: [...p.dep, ...(scope.leaveToday && onLeaveOn(p.id, at) ? ['On leave today'] : [])].join(' · ') }, texts: [p.n] }))

const clientsOf = (ws: readonly string[], fuzzy: boolean): Row[] =>
  currentClients()
    .filter((c) => every(ws, (w) => clientHolds(c, w, fuzzy)))
    .map((c) => ({ item: { key: `/clients/${c.n}`, label: c.n, hint: 'Client', sub: c.dn }, texts: [c.n, c.dn] }))

function prospectOf(l: Lead, ws: readonly string[], fuzzy: boolean): Row | null {
  const named = every(ws, (w) => near(l.co, w, fuzzy))
  const contacts = l.contacts.map((c) => c.n).filter((n) => ws.some((w) => near(n, w, fuzzy))).sort()
  if (l.st === 'won' || !(named || every(ws, (w) => near(l.co, w, fuzzy) || l.contacts.some((c) => near(c.n, w, fuzzy))))) return null
  const [contact] = named ? [] : contacts
  return { item: { key: `/clients/prospects/${l.id}`, label: l.co, hint: 'Prospect', ...(contact ? { sub: contact } : {}) }, texts: [l.co, ...contacts] }
}

const countiesOf = (ws: readonly string[], fuzzy: boolean): Row[] =>
  currentCounties()
    .filter((c) => every(ws, (w) => near(c.n, w, fuzzy) || c.st === w.toUpperCase()))
    .map((c) => ({ item: { key: `/counties?c=${c.id ?? `${c.st}-${c.n}`}`, label: c.n, hint: 'County', sub: c.st }, texts: [c.n] }))

function invoicesOf(r: Reading, ws: readonly string[], fuzzy: boolean): Row[] {
  const text = bare(r.q)
  const owners = new Set(clientsOf(ws, fuzzy).map((c) => c.item.label))
  return invoicesNow()
    .filter((i) => owners.has(i.cl) || (text.length >= 3 && bare(i.id).includes(text)))
    .sort((a, b) => +b.issued - +a.issued || (a.id < b.id ? 1 : -1))
    .map((i) => ({ item: { key: `/billing/${i.id}`, label: i.id, hint: 'Invoice', sub: [i.cl, i.m, i.st, usd(String(i.amt))].join(' · ') }, texts: [i.id, i.cl] }))
}

function holderOf(name: string | undefined): Person | null {
  const ws = searchWords(name ?? '')
  return (
    currentStaff()
      .filter((p) => p.active !== false && every(ws, (w) => startsWord(p.n, w)))
      .sort((a, b) => a.n.localeCompare(b.n) || (a.id < b.id ? -1 : 1))[0] ?? null
  )
}

function passOf(r: Reading, viewer: Person, at: Date, scope: SeedScope, holder: Person | null, fuzzy: boolean): Pass {
  const ws = searchWords(r.q)
  return {
    orders: seedOrders(r, viewer, at, holder, fuzzy),
    people: peopleOf(ws, fuzzy, scope, at),
    clients: scope.clients ? clientsOf(ws, fuzzy) : null,
    prospects: scope.prospects ? currentLeads().flatMap((l) => prospectOf(l, ws, fuzzy) ?? []) : null,
    counties: countiesOf(ws, fuzzy),
    invoices: scope.invoices ? invoicesOf(r, ws, fuzzy) : null,
  }
}

const empty = (p: Pass): boolean => [p.orders, p.people, p.clients, p.prospects, p.counties, p.invoices].every((g) => !g?.length)

const textsOf = (p: Pass): string[] => [p.orders, p.people, p.clients, p.prospects, p.counties, p.invoices].flatMap((g) => g?.flatMap((row) => row.texts) ?? [])

const narrow = <T extends { texts: string[] }>(rows: T[] | null, reads: ReadonlySet<string>): T[] | null => rows?.filter((row) => row.texts.some((t) => words(t).some((w) => reads.has(w)))) ?? null

const corrections = (typed: readonly string[], texts: readonly string[]): { typed: string; read: string }[] =>
  typed.flatMap((word) => {
    const read = closest(word, texts)
    return read && read !== word ? [{ typed: word, read }] : []
  })

const listed = (word: string) => (a: Row, b: Row): number => Number(!a.item.label.toLowerCase().startsWith(word)) - Number(!b.item.label.toLowerCase().startsWith(word)) || a.item.label.localeCompare(b.item.label)

const hitsOf = (rows: Row[] | null, word: string | null): { total: number; hits: FoundItem[] } | null => (rows ? { total: rows.length, hits: (word === null ? rows : [...rows].sort(listed(word))).slice(0, LIMIT).map((row) => row.item) } : null)

function foundOf(p: Pass, holder: Person | null, corrected: { typed: string; read: string }[], word: string): Found {
  const clients = hitsOf(p.clients, word)
  const prospects = hitsOf(p.prospects, word)
  return {
    orders: { total: p.orders.length, hits: p.orders.slice(0, LIMIT).map((row) => row.item) },
    people: hitsOf(p.people, word),
    clients: clients || prospects ? { total: (clients?.total ?? 0) + (prospects?.total ?? 0), hits: [...(clients?.hits ?? []), ...(prospects?.hits ?? [])] } : null,
    counties: hitsOf(p.counties, word),
    invoices: hitsOf(p.invoices, null),
    holder: holder ? { id: holder.id, name: holder.n } : null,
    corrected,
  }
}

export function seedSearch(r: Reading, viewer: Person, at: Date, scope: SeedScope): Found {
  const holder = r.filters.holder ? holderOf(r.filters.holder) : null
  const word = searchWords(r.q)[0] ?? ''
  const typed = [...new Set([...searchWords(r.q), ...searchWords(r.rest)])]
  const exact = passOf(r, viewer, at, scope, holder, false)
  if (!empty(exact) || !typed.some((w) => w.length >= FEWEST_LETTERS && /^\p{L}+$/u.test(w))) return foundOf(exact, holder, [], word)
  const loose = passOf(r, viewer, at, scope, holder, true)
  const reads = new Set(corrections(typed, textsOf(loose)).map((c) => c.read))
  const found: Pass = {
    orders: narrow(loose.orders, reads) ?? [],
    people: narrow(loose.people, reads),
    clients: narrow(loose.clients, reads),
    prospects: narrow(loose.prospects, reads),
    counties: narrow(loose.counties, reads) ?? [],
    invoices: narrow(loose.invoices, reads),
  }
  return foundOf(found, holder, corrections(typed, textsOf(found)), word)
}
