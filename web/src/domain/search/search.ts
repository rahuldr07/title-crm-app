import { MONTHS, parseIso } from '@/shared/lib/format'
import { istDay } from '@/shared/lib/ist'

const WHY_LABEL: Record<string, string> = {
  buyer: 'Buyer',
  seller: 'Seller',
  parcel: 'Parcel',
  lender: 'Lender',
  county: 'County',
  client_file_number: 'Client’s file number',
  product: 'Product',
  instructions: 'Client’s instructions',
  number: 'Order number',
  address: 'Address',
  client: 'Client',
}

export interface FoundItem {
  key: string
  label: string
  hint: string
  sub?: string
  account?: string
}

export interface OrderFound {
  key: string
  number: string
  uuid?: string
  title: string
  sub: string
  why: { label: string; value: string; whole: boolean }[]
  pills: { text: string; tone?: 'bad' | 'warn' | 'ok' }[]
  strength: number
  countyId?: string
  address: string
}

interface Hits<T> {
  total: number
  hits: T[]
}

export interface Found {
  orders: Hits<OrderFound> | null
  people: Hits<FoundItem> | null
  clients: Hits<FoundItem> | null
  counties: Hits<FoundItem> | null
  invoices: Hits<FoundItem> | null
  holder: { id: string; name: string } | null
  corrected: { typed: string; read: string }[]
}

export const totalOf = (f: Found): number => [f.orders, f.people, f.clients, f.counties, f.invoices].reduce((n, g) => n + (g?.total ?? 0), 0)

export interface SeedScope {
  person: (id: string) => boolean
  clients: boolean
  prospects: boolean
  invoices: boolean
  leaveToday: (person: { id: string; dep: readonly string[] }) => boolean
}

export const leaveSeen = (me: { id: string; dep: readonly string[] } | null, can: (key: string) => boolean): SeedScope['leaveToday'] => (p) =>
  can('leave.view') || (can('leave.approve') && !!me && (p.id === me.id || p.dep.some((d) => me.dep.includes(d))))

const IDENTIFIERS = new Set(['number', 'parcel', 'client_file_number'])

const HIDDEN = new Set(['number', 'address', 'client'])

export const shownWhy = (why: readonly { field: string; value: string }[]): OrderFound['why'] =>
  why.filter((w) => !HIDDEN.has(w.field)).map((w) => ({ label: WHY_LABEL[w.field] ?? w.field, value: w.value, whole: IDENTIFIERS.has(w.field) }))

const dayText = (instant: Date): string => {
  const d = parseIso(istDay(instant))
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

export function pillsOf(rush: boolean, sent: boolean, standing: string | null, due: Date): OrderFound['pills'] {
  return [
    ...(rush ? [{ text: 'Rush', tone: 'bad' as const }] : []),
    ...(sent ? [{ text: 'Sent', tone: 'ok' as const }] : []),
    ...(standing === 'late' ? [{ text: 'Late', tone: 'bad' as const }] : []),
    ...(standing === 'today' ? [{ text: 'Due today', tone: 'warn' as const }] : []),
    ...(standing === 'later' || standing === 'paused' ? [{ text: `Due ${dayText(due)}` }] : []),
  ]
}

export function clientsGroup(clients: Hits<FoundItem> | null, prospects: Hits<FoundItem> | null): Hits<FoundItem> | null {
  return clients || prospects ? { total: (clients?.total ?? 0) + (prospects?.total ?? 0), hits: [...(clients?.hits ?? []), ...(prospects?.hits ?? [])] } : null
}
