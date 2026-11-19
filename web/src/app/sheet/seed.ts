import { currentCounties } from '@/domain/counties/counties'
import type { ListOpt } from '@/shared/ui/Combobox'

export const COUNTY_OPTIONS: ListOpt<string>[] = currentCounties().map((c) => ({ v: `${c.n}, ${c.st}`, label: `${c.n}, ${c.st}`, group: c.st }))

export const LONG = {
  name: 'Bartholomew Venkataraman-Subramanian of Keystone Abstract Co',
  fact: 'Searched both parcels that share this address across the Cambria County recorder, prothonotary and tax claim indexes back to 2 January 1962.',
  act: 'Approve, then tell the whole search team',
} as const
