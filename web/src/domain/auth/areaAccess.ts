import type { Person } from '@/data/types'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { AREAS } from './registry'
import { AREA_KEYS, inArea, rowOf, scopeWord, switchesOf, type Area, type Grants } from './grants'
import { effectiveAccess, grantsOf, roleOf, secondRoleOf } from './permissions'

export const UNENFORCED_SCOPE = 'Department scope is not enforced yet, so a role set to a department works across the whole company today.'

export const COMPANY_TODAY = 'whole company today'

export interface AreaCell {
  text: string
  wide: boolean
}

export function areaCell(g: Grants, area: Area): AreaCell | null {
  const row = rowOf(g, area)
  const wide = inArea(area).some((k) => g[k] === 'department')
  if (row.lv === 'none') return switchesOf(area).some((k) => g[k]) ? { text: 'Switches only', wide } : null
  return { text: `${row.lv.charAt(0).toUpperCase()}${row.lv.slice(1)} · ${scopeWord(row.sc)}${row.custom ? ' · custom' : ''}`, wide }
}

export const cellText = (cell: AreaCell | null): string => (cell ? `${cell.text}${cell.wide ? ` (${COMPANY_TODAY})` : ''}` : '—')

export interface AreaAccess extends AreaCell {
  area: Area
  label: string
  from: string[]
}

type Holder = Pick<Person, 'r'> & { id?: string }

export function areaAccess(person: Holder): AreaAccess[] {
  const g = grantsOf(person)
  const rows = effectiveAccess(person)
  return AREA_KEYS.flatMap((area) => {
    const cell = areaCell(g, area)
    if (!cell) return []
    const keys = inArea(area)
    const from = rows
      .filter((r) => keys.includes(r.k))
      .flatMap((r) => r.from.map((f) => (f.until ? `${f.n} until ${fmtDate(parseIso(f.until))}` : f.n)))
    return [{ area, label: AREAS[area].label, ...cell, from: [...new Set(from)] }]
  })
}

export interface HeldRoles {
  job: string
  second: { n: string; until: string | null } | null
}

export function heldRoles(person: Holder): HeldRoles {
  const extra = secondRoleOf(person.id)
  return { job: roleOf(person.r).n, second: extra ? { n: extra.role.n, until: extra.until } : null }
}
