import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import { placeOf, type FieldKey, type FieldRow, type Names } from '@/domain/intake/takeIn'
import { etWall } from '@/domain/orders/orders.map'

export const DISMISS_AS: Record<'cancel' | 'question' | 'not_order', string> = {
  cancel: 'Cancel request, handled on the order',
  question: 'A question, not an order',
  not_order: 'Not an order',
}

export const dismissReason = (kind: keyof typeof DISMISS_AS, linked: boolean): string => (kind === 'cancel' && !linked ? 'Cancel request, no matching order' : DISMISS_AS[kind])

export const PICKED = new Set<FieldKey>(['client', 'product', 'county', 'due'])

export const NEEDED = new Set<FieldKey>(['client', 'product', 'address'])

export const ACTED = new Set(['typed', 'chosen', 'confirmed', 'left_for_searcher'])

const TIER: Record<string, string> = { standard: 'Standard', priority: 'Priority', rush: 'Rush' }

const ADDRESS = /^\s*(.+?)\s*,\s*(.+?)\s*,\s*([A-Za-z]{2})(?:\s+(\d{5}(?:-\d{4})?))?\s*$/

const names = (text: string): string[] => text.split(';').map((n) => n.trim()).filter(Boolean)

const blank = (text: string): string | null => text.trim() || null

export const startOf = (key: FieldKey, d: WireDraft): string =>
  ({
    client: d.client_id ?? '',
    file: d.client_file_number ?? '',
    product: d.product_id ?? '',
    due: d.tier,
    address: placeOf(d) ?? '',
    county: d.county_id ?? '',
    parcel: d.parcel_number ?? '',
    sellers: d.sellers.join('; '),
    buyers: d.buyers.join('; '),
    lender: d.lender ?? '',
    legal: d.legal_description ?? '',
  })[key]

export function bodyOf(key: FieldKey, text: string): DraftChange | string {
  if (key === 'address') {
    const m = ADDRESS.exec(text)
    if (!m) return 'Write the address as street, city, state and ZIP, like 1204 Oak Lane, Wilmington, DE 19803.'
    return { property_street: m[1] ?? null, property_city: m[2] ?? null, property_state: (m[3] ?? '').toUpperCase(), property_zip: m[4] ?? null }
  }
  if (key === 'due') return { tier: text === 'rush' || text === 'priority' ? text : 'standard' }
  if (key === 'sellers' || key === 'buyers') return { [key]: names(text) }
  const wire = { client: 'client_id', file: 'client_file_number', product: 'product_id', county: 'county_id', parcel: 'parcel_number', lender: 'lender', legal: 'legal_description' }[key]
  return { [wire]: blank(text) }
}

export const confirmOf = (row: FieldRow, d: WireDraft): DraftChange => ({ confirm: row.wire.filter((w) => d.readings[w]?.state === 'unsure') })

export function statusLine(d: WireDraft, left: number): string {
  if (d.status === 'created' && d.automatic) return `Created automatically · order ${d.order_number ?? ''}. The form and the email are saved on it.`
  if (d.status === 'created') return d.applied ? `Order ${d.order_number ?? ''} was updated from this email.` : `Done · order ${d.order_number ?? ''}. The form and the email are saved on it.`
  if (d.status === 'dismissed') return d.dismiss_reason ? `Dismissed: ${d.dismiss_reason}` : 'Dismissed.'
  if (d.reading === 'reading') return 'Still reading the form…'
  const to = d.duplicate_of_order_number
  if (d.kind === 'change') return to ? `This mail asks to change order ${to}.` : 'This mail asks to change an order, but no open order matches it.'
  if (d.kind === 'cancel') return to ? `This mail asks to cancel order ${to}. Cancel it on the order, then dismiss this mail.` : 'This mail asks to cancel an order, but no open order matches it.'
  if (d.kind === 'question') return 'This mail asks a question; it is not an order. Answer it from your mail, then dismiss it.'
  if (d.kind === 'not_order') return 'This mail does not look like an order. Dismiss it, or fill it in and create the order if it is one.'
  if (left) return `${left} ${left === 1 ? 'thing' : 'things'} to check before this becomes an order.`
  if (d.duplicate_of_order_number) return 'This looks like an order you already have.'
  return 'Everything was read clearly. Glance at the form, then press Enter.'
}

const LEAD: Record<string, string> = { product_id: 'Product', tier: 'Speed', county_id: 'County' }

const NOUN: Record<string, string> = {
  client_file_number: 'client file no.',
  property_street: 'street',
  property_city: 'city',
  property_state: 'state',
  property_zip: 'ZIP',
  parcel_number: 'parcel no.',
  buyers: 'buyer',
  sellers: 'seller',
}

export const canApply = (d: WireDraft): boolean => d.changes.some((c) => !LEAD[c.field])

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function changeText(d: WireDraft, n: Names): string {
  if (d.duplicate_of_order_status === null) return 'It may be a revision of an order you can’t see. Ask a lead to compare them.'
  const order = d.duplicate_of_order_number ?? ''
  const word = (field: string, v: string | null) => (v === null ? 'nothing' : field === 'product_id' ? n.product(v) : field === 'county_id' ? n.county(v) : (TIER[v] ?? v))
  const told = d.changes.filter((c) => !LEAD[c.field]).map((c) => {
    const many = c.field === 'instructions' || (c.draft ?? '').includes(';')
    const noun = c.field === 'instructions' ? 'instructions' : `${NOUN[c.field] ?? c.field}${many ? 's' : ''}`
    return `the ${noun} ${many ? 'are' : 'is'} now “${c.draft ?? ''}”. Order ${order} ${c.order ? `says “${c.order}”` : 'has none'}.`
  })
  const asked = d.changes.filter((c) => LEAD[c.field]).map((c) => `${LEAD[c.field] ?? ''} changed from ${word(c.field, c.order)} to ${word(c.field, c.draft)}. Ask a lead to change it on the order.`)
  const head = told.length === 1 ? `One thing changed: ${told[0] ?? ''}` : told.length ? `${told.length} things changed. ${told.map(capital).join(' ')}` : ''
  return [head, ...asked].filter(Boolean).join(' ') || 'Nothing changed.'
}

export const whenOf = (iso: string, server: boolean): Date => (server ? etWall(iso) : new Date(iso))

const PERSON = new Set(['changed', 'reopened', 'retried', 'dismissed'])

export function withoutRepeats<T extends { e: { step: string }; text: string }>(steps: readonly T[]): T[] {
  return steps.filter((s, i) => {
    const last = steps.slice(0, i).findLast((p) => p.e.step === 'checked' || PERSON.has(p.e.step))
    return s.e.step !== 'checked' || last?.e.step !== 'checked' || last.text !== s.text
  })
}
