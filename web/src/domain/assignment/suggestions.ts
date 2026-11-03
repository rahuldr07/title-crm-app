import type { WireCapacityRow, WireStageCode } from './assignment.api'

const DEPARTMENT: Record<WireStageCode, string> = {
  search: 'search',
  search_qc: 'search_qc',
  typing: 'typing',
  typing_qc: 'typing_qc',
  rts: 'rts',
}

const worksIn = (p: WireCapacityRow, stage: WireStageCode): boolean =>
  p.departments.length === 0 || p.departments.some((d) => d.toLowerCase().replace(/\s+/g, '_') === DEPARTMENT[stage])

export function suggestionsFor(stage: WireStageCode, people: readonly WireCapacityRow[]): WireCapacityRow[] {
  return people
    .filter((p) => worksIn(p, stage))
    .sort((a, b) => Number(b.available) - Number(a.available) || b.room - a.room || a.name.localeCompare(b.name))
}
