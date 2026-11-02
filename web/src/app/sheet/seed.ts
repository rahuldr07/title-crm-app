import { currentCounties } from '@/domain/counties/counties'
import type { ListOpt } from '@/shared/ui/Combobox'

export const COUNTY_OPTIONS: ListOpt<string>[] = currentCounties().map((c) => ({ v: `${c.n}, ${c.st}`, label: `${c.n}, ${c.st}`, group: c.st }))
