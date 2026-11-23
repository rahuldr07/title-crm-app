import type { Target } from '@/shared/lib/docView'
import type { Instruction, Reading } from './intake.api'
import { GROUPS, LABELS, WIRES, targetOf, type FieldKey } from './takeIn'

const COMPANY = /\b(llc|inc|trust|bank|corporation|company|association)\b/i
const ESTATE = /^estate of\s+/i
const SUFFIX = /^(jr|sr|ii|iii|iv)$/i
const PARTICLE = /^(st|van|von|de|del|della|da|di|du|la|le|mc|mac|o')$/i

function lastFirst(name: string): { text: string; note: 'estate' | null } {
  const note = ESTATE.test(name.trim()) ? 'estate' : null
  const plain = name.trim().replace(ESTATE, '')
  if (COMPANY.test(plain)) return { text: plain.toUpperCase(), note }
  const [head = '', ...tail] = plain.split(',')
  const after = tail.join(' ').replace(/\./g, ' ').trim()
  if (after && !SUFFIX.test(after)) return { text: `${head.trim()}, ${after}`.replace(/\s+/g, ' ').toUpperCase(), note }
  const words = plain.replace(/[.,]/g, ' ').split(/\s+/).filter(Boolean)
  const suffix = words.length > 2 && SUFFIX.test(words.at(-1) ?? '') ? words.pop() : undefined
  let last = words.pop() ?? ''
  while (words.length > 1 && PARTICLE.test(words.at(-1) ?? '')) {
    const particle = words.pop() ?? ''
    last = particle.endsWith("'") ? `${particle}${last}` : `${particle} ${last}`
  }
  return { text: `${[last, words.join(' ')].filter(Boolean).join(', ')}${suffix ? ` ${suffix}` : ''}`.toUpperCase(), note }
}

const parcelForms = (p: string): string[] => {
  const bare = p.replace(/[-.\s]/g, '')
  return !p.trim() ? [] : bare !== p ? [p, bare] : [p]
}

const streetAlone = (street: string): string => street.split(',')[0]?.trim() ?? street

export interface BoardRow {
  key: string
  label: string
  values: readonly { text: string; note: string | null }[]
  target: Target | null
}

export interface OrderForm {
  client: string | null
  file: string | null
  product: string | null
  due: string | null
  address: string | null
  county: string | null
  parcel: string | null
  sellers: readonly string[]
  buyers: readonly string[]
  readings: Readonly<Record<string, Reading>>
  instructions: readonly Instruction[]
  legal_description: string | null
  lender: string | null
  former_names: readonly string[]
  revised: { at: Date; fields: readonly string[] } | null
  received: string
  effective: string | null
}

const v = (text: string, note: string | null = null) => ({ text, note })

const one = (text: string | null) => (text ? [v(text)] : [])

const people = (names: readonly string[]): string[] => names.flatMap((n) => n.split(/\s*;\s*/)).filter(Boolean)

const at = (o: OrderForm, key: string, label: string, wires: readonly string[]): Target =>
  targetOf(key, label, wires.map((w) => o.readings[w]?.source).find((s) => s) ?? null)

const field = (o: OrderForm, key: FieldKey, label = LABELS[key]): Pick<BoardRow, 'key' | 'label' | 'target'> => ({ key, label, target: at(o, key, label, WIRES[key]) })

const andList = (names: readonly string[]): string | null =>
  names.length < 2 ? (names[0] ?? null) : `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`

const formerTarget = (o: OrderForm, name: string): Target =>
  targetOf('former', 'Also known as', o.instructions.find((i) => i.text.toLowerCase().includes(name.toLowerCase()))?.source ?? null)

const filled = (rows: BoardRow[]): BoardRow[] => rows.filter((r) => r.values.length)

export function searchRows(o: OrderForm): BoardRow[] {
  const names = people([...o.sellers, ...o.buyers]).map((n) => lastFirst(n)).map((n) => v(n.text, n.note))
  const former = o.former_names.map((n) => v(lastFirst(n).text, 'former name'))
  return filled([
    { key: 'names', label: 'Names', values: [...names, ...former], target: at(o, 'names', 'Names', ['sellers', 'buyers']) },
    { ...field(o, 'parcel', 'Parcel'), values: o.parcel ? parcelForms(o.parcel).map((t, i) => v(t, i ? 'no dashes' : null)) : [] },
    { ...field(o, 'address', 'Street'), values: o.address ? [v(streetAlone(o.address)), v(o.address, 'full')] : [] },
    { ...field(o, 'county'), values: one(o.county) },
    { ...field(o, 'product', 'How far back'), values: one(o.product) },
  ])
}

export function typeRows(o: OrderForm): BoardRow[] {
  return filled([
    { ...field(o, 'file'), values: one(o.file) },
    { ...field(o, 'sellers', 'Sellers'), values: one(andList(people(o.sellers))) },
    ...o.former_names.map((n) => ({ key: 'former', label: 'Also known as', values: [v(n)], target: formerTarget(o, n) })),
    { ...field(o, 'buyers', 'Buyers'), values: one(andList(people(o.buyers))) },
    { ...field(o, 'lender'), values: one(o.lender) },
    { ...field(o, 'address', 'Property'), values: one(o.address) },
    { ...field(o, 'parcel', 'Parcel'), values: one(o.parcel) },
    { ...field(o, 'legal'), values: one(o.legal_description) },
  ])
}

const VALUE: Record<FieldKey, (o: OrderForm) => string | null> = {
  client: (o) => o.client,
  file: (o) => o.file,
  product: (o) => o.product,
  due: (o) => o.due,
  address: (o) => o.address,
  county: (o) => o.county,
  parcel: (o) => o.parcel,
  sellers: (o) => o.sellers.join('; ') || null,
  buyers: (o) => o.buyers.join('; ') || null,
  lender: (o) => o.lender,
  legal: (o) => o.legal_description,
}

export function checkRows(o: OrderForm): BoardRow[] {
  return [
    ...[...GROUPS.flatMap((g) => g.keys), 'legal' as const].map((key) => ({ ...field(o, key), values: one(VALUE[key](o)) })),
    ...o.instructions.map((i, n) => ({ key: `instruction-${n}`, label: 'Client instruction', values: [v(i.text)], target: targetOf(`instruction-${n}`, 'This instruction', i.source) })),
  ]
}
