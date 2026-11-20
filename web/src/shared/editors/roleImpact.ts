import type { PermissionScope } from '@/domain/auth/registry'
import { scopeWord, type Grants } from '@/domain/auth/grants'
import { permLabel } from '@/domain/auth/modules'
import type { Person } from '@/data/types'

type Key = keyof Grants

const said = (k: Key, sc: PermissionScope) => `${permLabel(k).toLowerCase()} (${scopeWord(sc)})`

export function changesOf(was: Grants, next: Grants): { gains: string[]; loses: string[] } {
  const keys = [...new Set([...Object.keys(was), ...Object.keys(next)])] as Key[]
  const gains: string[] = []
  const loses: string[] = []
  for (const k of keys) {
    const a = was[k]
    const b = next[k]
    if (a === b) continue
    if (!a && b) gains.push(said(k, b))
    else if (a && !b) loses.push(said(k, a))
    else if (a && b) (b === 'company' || (b === 'department' && a === 'own') ? gains : loses).push(`${permLabel(k).toLowerCase()} (${scopeWord(a)} → ${scopeWord(b)})`)
  }
  return { gains, loses }
}

export function impactFacts(holders: readonly Pick<Person, 'n'>[], was: Grants, next: Grants, isNew: boolean): [string, string][] {
  const { gains, loses } = changesOf(was, next)
  const who = holders.length ? holders.map((h) => h.n).join(', ') : 'Nobody yet'
  if (isNew || !holders.length) return [['People', `${who}. Nothing changes until you give it to someone.`]]
  return [
    ['People', who],
    ...(loses.length ? ([['They lose', loses.join('; ')]] as [string, string][]) : []),
    ...(gains.length ? ([['They gain', gains.join('; ')]] as [string, string][]) : []),
    ...(!gains.length && !loses.length ? ([['Access', 'No change to what anyone can do']] as [string, string][]) : []),
  ]
}
