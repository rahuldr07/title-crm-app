import type { Box, Doc, DocSet, Target } from '@/shared/lib/docView'
import { attachmentHref, type DraftChange, type DraftKind, type Documents, type pageImageHref, type Reading, type Source, type WireDraft } from './intake.api'

export type FieldKey = 'client' | 'file' | 'product' | 'due' | 'address' | 'county' | 'parcel' | 'sellers' | 'buyers' | 'lender' | 'legal'

export const GROUPS: readonly { title: 'Order' | 'Property' | 'People'; keys: readonly FieldKey[] }[] = [
  { title: 'Order', keys: ['client', 'file', 'product', 'due'] },
  { title: 'Property', keys: ['address', 'county', 'parcel'] },
  { title: 'People', keys: ['sellers', 'buyers', 'lender'] },
]

export const LABELS: Record<FieldKey, string> = {
  client: 'Client',
  file: 'Client file no.',
  product: 'Product',
  due: 'Speed and due',
  address: 'Address',
  county: 'County',
  parcel: 'Parcel no.',
  sellers: 'Sellers / owners',
  buyers: 'Buyers / borrowers',
  lender: 'Lender',
  legal: 'Legal description',
}

export const WIRES: Record<FieldKey, readonly string[]> = {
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

export interface Names {
  client: (id: string) => string
  code: (id: string) => string
  product: (id: string) => string
  county: (id: string) => string
}

export interface FieldRow {
  key: FieldKey
  label: string
  value: string | null
  state: string
  target: Target | null
  options: readonly { value: string; from: 'form' | 'email' | 'other'; target: Target; change: DraftChange }[]
  wire: readonly string[]
}

const PROBLEMS = new Set(['conflict', 'unreadable', 'missing', 'unsure'])
const RANK = ['conflict', 'unreadable', 'missing', 'unsure', 'left_for_searcher', 'typed', 'chosen', 'confirmed', 'read']
const ACTED = new Set(['typed', 'chosen', 'confirmed', 'left_for_searcher'])
const MISSING: Reading = { state: 'missing', source: null, options: [], by: 'rules' }
const TIER: Record<string, string> = { standard: 'Standard', priority: 'Priority', rush: 'Rush' }

const PROBLEMS_OF_MAIL: Record<string, { chip: string; line: string }> = {
  too_large: { chip: 'Couldn’t read: too large', line: 'This mail is too large to read. Ask the client to send it again.' },
  unreadable: { chip: 'Couldn’t read the mail', line: 'This mail could not be read. Ask the client to send it again.' },
  not_fetched: { chip: 'Couldn’t fetch the mail', line: 'The mail could not be fetched from the mail provider. Try again to fetch it.' },
}

const UNKNOWN_PROBLEM = { chip: 'Needs a look', line: 'This mail needs a look.' }

export const problemOfMail = (problem: string): { chip: string; line: string } => PROBLEMS_OF_MAIL[problem] ?? UNKNOWN_PROBLEM

export const KINDS: Record<Exclude<DraftKind, 'new_order'>, { word: string; tone: 'r' | 'b' | 'n'; chip: (number: string | null) => string }> = {
  change: { word: 'a change', tone: 'r', chip: (n) => (n ? `Change to ${n}` : 'Change to an order') },
  cancel: { word: 'a cancellation', tone: 'r', chip: (n) => (n ? `Cancel ${n}` : 'Cancel an order') },
  question: { word: 'a question', tone: 'b', chip: () => 'A question' },
  not_order: { word: 'not an order', tone: 'n', chip: () => 'Not an order' },
}

export const batchOf = (d: Pick<WireDraft, 'position' | 'orders_in_mail'>): string | null => (d.orders_in_mail > 1 ? `${d.position + 1} of ${d.orders_in_mail} in this mail` : null)

export const isProblem = (state: string): boolean => PROBLEMS.has(state)

export const targetOf = (key: string, label: string, s: Source | null): Target =>
  s
    ? { key, label, document: s.document, page: s.page, box: s.box?.length === 4 ? (s.box as unknown as Box) : null, line: s.line }
    : { key, label, document: '', page: null, box: null, line: null }

export const placeOf = (d: Pick<WireDraft, 'property_street' | 'property_city' | 'property_state' | 'property_zip'>): string | null =>
  [d.property_street, d.property_city, [d.property_state, d.property_zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') || null

const VALUE: Record<FieldKey, (d: WireDraft, n: Names) => string | null> = {
  client: (d, n) => (d.client_id ? n.client(d.client_id) : null),
  file: (d) => d.client_file_number,
  product: (d, n) => (d.product_id ? n.product(d.product_id) : null),
  due: (d) => TIER[d.tier] ?? d.tier,
  address: placeOf,
  county: (d, n) => (d.county_id ? n.county(d.county_id) : null),
  parcel: (d) => d.parcel_number,
  sellers: (d) => d.sellers.join('; ') || null,
  buyers: (d) => d.buyers.join('; ') || null,
  lender: (d) => d.lender,
  legal: (d) => d.legal_description,
}

const optionText = (wire: string, v: string | string[], n: Names): string =>
  Array.isArray(v)
    ? v.join('; ')
    : wire === 'client_id'
      ? n.client(v)
      : wire === 'product_id'
        ? n.product(v)
        : wire === 'county_id'
          ? n.county(v)
          : wire === 'tier'
            ? (TIER[v] ?? v)
            : v

const readingsOf = (d: WireDraft, key: FieldKey): [string, Reading][] =>
  WIRES[key].flatMap((w): [string, Reading][] => {
    const r = d.readings[w]
    return r ? [[w, r]] : d.missing.includes(w) ? [[w, MISSING]] : []
  })

const worstOf = (read: [string, Reading][]): [string, Reading] | undefined =>
  read.reduce<[string, Reading] | undefined>((a, b) => (!a || RANK.indexOf(b[1].state) < RANK.indexOf(a[1].state) ? b : a), undefined)

const KEYS: readonly FieldKey[] = [...GROUPS.flatMap((g) => g.keys), 'legal']

const hasProblem = (d: WireDraft, key: FieldKey): boolean => readingsOf(d, key).some(([, r]) => isProblem(r.state))

export function rowsOf(d: WireDraft, names: Names): FieldRow[] {
  return KEYS.filter((key) => key !== 'legal' || hasProblem(d, key)).map((key) => {
    const read = readingsOf(d, key)
    const worst = worstOf(read)
    const value = VALUE[key](d, names) || null
    const label = LABELS[key]
    const source = worst?.[1].source ?? (worst && ACTED.has(worst[1].state) ? null : (read.find(([, r]) => r.source)?.[1].source ?? null))
    return {
      key,
      label,
      value,
      state: worst?.[1].state ?? (value ? 'read' : 'none'),
      target: targetOf(key, label, source),
      options: worst ? worst[1].options.map((o) => ({ value: optionText(worst[0], o.value, names), from: o.from, target: targetOf(key, label, o.source), change: { [worst[0]]: o.value } })) : [],
      wire: WIRES[key],
    }
  })
}

export const problemsOf = (rows: FieldRow[]): FieldKey[] => rows.filter((r) => isProblem(r.state)).map((r) => r.key)

const problemKeys = (d: WireDraft): FieldKey[] => KEYS.filter((key) => hasProblem(d, key))

export function chipOf(d: WireDraft): { text: string; tone: 'v' | 'r' | 'b' | 'n' } {
  if (d.status === 'created') return { text: `${d.automatic ? 'Done automatically' : 'Done'} · ${d.order_number ?? ''}`, tone: 'v' }
  if (d.status === 'dismissed') return { text: 'Dismissed', tone: 'n' }
  const left = problemKeys(d).length
  const filled = (d.problem === 'too_large' || d.problem === 'unreadable') && !left
  if (d.problem && !filled) return { text: problemOfMail(d.problem).chip, tone: 'r' }
  if (d.reading === 'reading') return { text: 'Still reading', tone: 'b' }
  if (d.kind !== 'new_order') return { text: KINDS[d.kind].chip(d.duplicate_of_order_number), tone: KINDS[d.kind].tone }
  if (d.duplicate_of_order_number) return { text: `Looks like ${d.duplicate_of_order_number}`, tone: 'r' }
  if (!left) return { text: 'Ready', tone: 'v' }
  const hard = Object.values(d.readings).some((r) => r.state === 'unsure' || r.state === 'unreadable')
  return { text: `${hard ? 'Hard to read · ' : ''}${left} to check`, tone: 'r' }
}

export const queueOf = (ds: readonly WireDraft[]): WireDraft[] =>
  [...ds].sort((a, b) => Number(b.tier === 'rush') - Number(a.tier === 'rush') || a.message.received_at.localeCompare(b.message.received_at) || a.message.id.localeCompare(b.message.id) || a.position - b.position)

const stem = (name: string): string => name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim()

type WireFile = Documents['files'][number]

const noteOf = (f: WireFile): string | null =>
  f.read_state === 'unreadable' || f.read_state === 'locked'
    ? 'This file could not be opened. Download it to look at it.'
    : f.read_state === null
      ? 'Still reading this file…'
      : f.page_count !== null && f.pages_kept !== null && f.pages_kept < f.page_count
        ? `Only the first ${f.pages_kept} of ${f.page_count} pages are shown here. Download the file to see the rest.`
        : null

export function docSetOf(d: Documents, pageHref: typeof pageImageHref): DocSet {
  const shown = d.files.filter((f) => f.role !== 'file' && f.read_state !== 'not_a_document')
  const doc = (f: WireFile): Doc => ({
    id: f.id,
    tab: f.role === 'form' ? 'Order form' : stem(f.filename),
    tag: f.role === 'form' ? 'Form' : stem(f.filename),
    kind: f.role === 'form' ? 'form' : 'other',
    pages: f.pages.map((p) => ({ id: p.id, number: p.number, ratio: p.ratio, image: pageHref(p.id, 'full'), thumb: pageHref(p.id, 'thumb'), scanned: p.scanned, lines: [] })),
    text: [],
    download: { href: attachmentHref(f.id), name: f.filename },
    note: noteOf(f),
  })
  const email: Doc = { id: 'email', tab: 'Email', tag: 'Email', kind: 'email', pages: [], text: d.email.lines, download: null, note: null }
  return {
    docs: [...shown.filter((f) => f.role === 'form').map(doc), email, ...shown.filter((f) => f.role !== 'form').map(doc)],
    files: d.files.filter((f) => !shown.includes(f)).map((f) => ({ href: attachmentHref(f.id), name: f.filename })),
  }
}

export function joinSets(sets: readonly DocSet[]): DocSet {
  return {
    docs: sets.flatMap((s, i) => (i ? s.docs.map((d) => ({ ...d, id: d.id === 'email' ? `email-${i}` : d.id, tab: `Earlier ${d.tab.toLowerCase()}` })) : s.docs)),
    files: sets.flatMap((s) => s.files),
  }
}
