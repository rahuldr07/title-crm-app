import type { Person } from '@/data/types'
import { fmtDate, parseIso } from '@/shared/lib/format'
import { AREAS } from './registry'
import { AREA_KEYS, inArea, type Area, type Grants } from './grants'
import { POWERS, SCOPE_NAME, SENSITIVE, rowOfArea, summarise } from './modules'
import { effectiveAccess, grantsOf, roleOf, secondRoleOf } from './permissions'

export const UNENFORCED_SCOPE = 'Department scope is not enforced yet, so a role set to a department works across the whole company today.'

export const COMPANY_TODAY = 'whole company today'

export interface AreaCell {
  text: string
  words: string
  scope: string
  wide: boolean
}

export function areaCell(g: Grants, area: Area): AreaCell | null {
  const wide = inArea(area).some((k) => g[k] === 'department')
  const row = rowOfArea(area)
  const s = row ? summarise(g, row) : null
  const extra = inArea(area).filter((k) => (SENSITIVE.includes(k) || POWERS.includes(k)) && g[k]).length
  const extraWords = extra ? `${extra} ${area === 'access' || area === 'company' ? 'admin power' : 'sensitive item'}${extra === 1 ? '' : 's'}` : ''
  if (!s) return extra ? { text: extraWords, words: extraWords, scope: '', wide } : null
  const words = [...s.words, ...(s.more ? [`${s.more} more`] : []), ...(extraWords ? [extraWords] : [])].join(', ')
  const scope = s.scope ? SCOPE_NAME[s.scope] : ''
  return { text: scope ? `${words} · ${scope.toLowerCase()}` : words, words, scope, wide }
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
    return [{ area, label: rowOfArea(area)?.label ?? AREAS[area].label, ...cell, from: [...new Set(from)] }]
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
