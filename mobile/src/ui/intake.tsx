import type { Draft, DraftChange, IntakeNames, Reading } from '@/data/types'

export type FieldKey = 'client' | 'file' | 'product' | 'due' | 'address' | 'county' | 'parcel' | 'sellers' | 'buyers' | 'lender' | 'legal'

type Wire = DraftChange['confirm'][number]

export const GROUPS: readonly { title: string; keys: readonly FieldKey[] }[] = [
  { title: 'Order', keys: ['client', 'file', 'product', 'due'] },
  { title: 'Property', keys: ['address', 'county', 'parcel'] },
  { title: 'People', keys: ['sellers', 'buyers', 'lender'] },
]

export const LABELS: Record<FieldKey, string> = {
  client: 'Client',
  file: 'Client file no.',
  product: 'Product',
  due: 'Speed',
  address: 'Address',
  county: 'County',
  parcel: 'Parcel no.',
  sellers: 'Sellers / owners',
  buyers: 'Buyers / borrowers',
  lender: 'Lender',
  legal: 'Legal description',
}

export const WIRES: Record<FieldKey, readonly Wire[]> = {
  client: ['client_id'],
  file: ['client_file_number'],
  product: ['product_id'],
  due: ['tier'],
  address: ['property_street', 'property_city', 'property_state', 'property_zip'],
  county: ['county_id'],
  parcel: ['parcel_number'],
  sellers: ['sellers'],
  buyers: ['buyers'],
  lender: ['lender'],
  legal: ['legal_description'],
}

export const TYPABLE: Partial<Record<FieldKey, Wire>> = { file: 'client_file_number', parcel: 'parcel_number', lender: 'lender', legal: 'legal_description' }

const PROBLEMS = new Set(['conflict', 'unreadable', 'missing', 'unsure'])
const RANK = ['conflict', 'unreadable', 'missing', 'unsure', 'left_for_searcher', 'typed', 'chosen', 'confirmed', 'read']
const MISSING: Reading = { state: 'missing', source: null, options: [], by: 'rules' }
const TIER: Record<string, string> = { standard: 'Standard', priority: 'Priority', rush: 'Rush' }

export const STATE: Record<string, { label: string; tone: 'danger' | 'warning' | 'success' | 'neutral' | 'info' }> = {
  conflict: { label: 'Two answers', tone: 'danger' },
  unreadable: { label: 'Hard to read', tone: 'danger' },
  missing: { label: 'Missing', tone: 'warning' },
  unsure: { label: 'Not sure', tone: 'warning' },
  left_for_searcher: { label: 'Left for the searcher', tone: 'neutral' },
  typed: { label: 'Typed in', tone: 'info' },
  chosen: { label: 'Picked', tone: 'info' },
  confirmed: { label: 'Checked', tone: 'success' },
  read: { label: 'Read', tone: 'success' },
}

export const isProblem = (state: string) => PROBLEMS.has(state)

export const placeOf = (d: Pick<Draft, 'property_street' | 'property_city' | 'property_state' | 'property_zip'>) =>
  [d.property_street, d.property_city, [d.property_state, d.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null

const name = (map: Record<string, string>, id: string) => map[id] ?? id

const VALUE: Record<FieldKey, (d: Draft, n: IntakeNames) => string | null> = {
  client: (d, n) => (d.client_id ? name(n.clients, d.client_id) : null),
  file: (d) => d.client_file_number,
  product: (d, n) => (d.product_id ? name(n.products, d.product_id) : null),
  due: (d) => TIER[d.tier] ?? d.tier,
  address: placeOf,
  county: (d, n) => (d.county_id ? name(n.counties, d.county_id) : null),
  parcel: (d) => d.parcel_number,
  sellers: (d) => d.sellers.join('; ') || null,
  buyers: (d) => d.buyers.join('; ') || null,
  lender: (d) => d.lender,
  legal: (d) => d.legal_description,
}

const optionText = (wire: string, v: string | string[], n: IntakeNames) =>
  Array.isArray(v) ? v.join('; ') : wire === 'client_id' ? name(n.clients, v) : wire === 'product_id' ? name(n.products, v) : wire === 'county_id' ? name(n.counties, v) : wire === 'tier' ? (TIER[v] ?? v) : v

const readingsOf = (d: Draft, key: FieldKey): [Wire, Reading][] =>
  WIRES[key].flatMap((w): [Wire, Reading][] => {
    const r = d.readings[w]
    return r ? [[w, r]] : d.missing.includes(w) ? [[w, MISSING]] : []
  })

const worstOf = (read: [Wire, Reading][]) => read.reduce<[Wire, Reading] | undefined>((a, b) => (!a || RANK.indexOf(b[1].state) < RANK.indexOf(a[1].state) ? b : a), undefined)

const KEYS: readonly FieldKey[] = [...GROUPS.flatMap((g) => g.keys), 'legal']

const hasProblem = (d: Draft, key: FieldKey) => readingsOf(d, key).some(([, r]) => isProblem(r.state))

export type FieldRow = { key: FieldKey; label: string; value: string | null; state: string; wire: Wire | null; quote: string | null; options: { text: string; from: string; change: Partial<DraftChange> }[] }

export function rowsOf(d: Draft, names: IntakeNames): FieldRow[] {
  return KEYS.filter((key) => key !== 'legal' || hasProblem(d, key)).map((key) => {
    const read = readingsOf(d, key)
    const worst = worstOf(read)
    const value = VALUE[key](d, names) || null
    return {
      key,
      label: LABELS[key],
      value,
      state: worst?.[1].state ?? (value ? 'read' : 'none'),
      wire: worst?.[0] ?? null,
      quote: worst?.[1].source?.quote ?? read.find(([, r]) => r.source)?.[1].source?.quote ?? null,
      options: worst ? worst[1].options.map((o) => ({ text: optionText(worst[0], o.value, names), from: o.from, change: { [worst[0]]: o.value } })) : [],
    }
  })
}

export const problemsOf = (rows: FieldRow[]) => rows.filter((r) => isProblem(r.state))

export function chipOf(d: Draft): { text: string; tone: 'success' | 'danger' | 'info' | 'neutral' | 'warning' } {
  if (d.status === 'created') return { text: d.applied ? `Updated ${d.order_number ?? ''}` : `Done · ${d.order_number ?? ''}`, tone: 'success' }
  if (d.status === 'dismissed') return { text: 'Dismissed', tone: 'neutral' }
  if (d.reading === 'reading') return { text: 'Still reading', tone: 'info' }
  if (d.duplicate_of_order_number) return { text: `Looks like ${d.duplicate_of_order_number}`, tone: 'danger' }
  const left = KEYS.filter((k) => hasProblem(d, k)).length
  if (!left) return { text: 'Ready', tone: 'success' }
  const hard = Object.values(d.readings).some((r) => r.state === 'unsure' || r.state === 'unreadable')
  return { text: `${hard ? 'Hard to read · ' : ''}${left} to check`, tone: 'warning' }
}

export const queueOf = (ds: readonly Draft[]) => [...ds].sort((a, b) => Number(b.tier === 'rush') - Number(a.tier === 'rush') || a.message.received_at.localeCompare(b.message.received_at))

export const change = (c: Partial<DraftChange>): DraftChange => ({ confirm: [], leave_for_searcher: [], ...c })

export const size = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)
