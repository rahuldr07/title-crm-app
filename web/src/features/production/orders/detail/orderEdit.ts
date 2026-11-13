import type { OrderEdit, WireOrderDetail } from '@/domain/orders/orders.api'
import type { OrderEditValues } from './orderEditSchema'

const lines = (text: string): string[] => text.split('\n').map((x) => x.trim()).filter(Boolean)

export const valuesOf = (d: WireOrderDetail): OrderEditValues => ({
  file: d.client_file_number ?? '',
  street: d.property_street,
  city: d.property_city,
  state: d.property_state,
  zip: d.property_zip ?? '',
  parcel: d.parcel_number ?? '',
  effective: d.effective_on ?? '',
  instructions: d.instructions ?? '',
  buyers: d.buyers.join('\n'),
  sellers: d.sellers.join('\n'),
})

export function editOf(before: OrderEditValues, v: OrderEditValues): OrderEdit {
  const out: OrderEdit = {}
  const text = (k: keyof OrderEditValues) => (v[k].trim() !== before[k].trim() && v[k].trim() ? v[k].trim() : undefined)
  const file = text('file')
  const street = text('street')
  const city = text('city')
  const state = text('state')
  const zip = text('zip')
  const parcel = text('parcel')
  const effective = text('effective')
  const instructions = text('instructions')
  if (file) out.client_file_number = file
  if (street) out.property_street = street
  if (city) out.property_city = city
  if (state) out.property_state = state
  if (zip) out.property_zip = zip
  if (parcel) out.parcel_number = parcel
  if (effective) out.effective_on = effective
  if (instructions) out.instructions = instructions
  if (lines(v.buyers).join('|') !== lines(before.buyers).join('|')) out.buyers = lines(v.buyers)
  if (lines(v.sellers).join('|') !== lines(before.sellers).join('|')) out.sellers = lines(v.sellers)
  return out
}
