import type { DraftChange, WireDraft } from '@/domain/intake/intake.api'
import type { DraftValues } from './draftSchema'

export const FIELD_NAME: Record<string, string> = {
  client_id: 'Client',
  client_file_number: 'File number',
  product_id: 'Product',
  tier: 'Turnaround',
  property_street: 'Street',
  property_city: 'City',
  property_state: 'State',
  property_zip: 'ZIP',
  county_id: 'County',
  buyers: 'Buyers',
  sellers: 'Sellers',
}

export const valuesOf = (d: WireDraft): DraftValues => ({
  client: d.client_id ?? '',
  file: d.client_file_number ?? '',
  product: d.product_id ?? '',
  tier: d.tier,
  street: d.property_street ?? '',
  city: d.property_city ?? '',
  state: d.property_state ?? '',
  zip: d.property_zip ?? '',
  county: d.county_id ?? '',
})

export const changeOf = (v: DraftValues): DraftChange => ({
  client_id: v.client || null,
  client_file_number: v.file.trim() || null,
  product_id: v.product || null,
  tier: v.tier,
  property_street: v.street.trim() || null,
  property_city: v.city.trim() || null,
  property_state: v.state.trim() || null,
  property_zip: v.zip.trim() || null,
  county_id: v.county || null,
})

export const sizeText = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`)

export const missingText = (missing: readonly string[]): string => missing.map((k) => FIELD_NAME[k] ?? k).join(', ')
