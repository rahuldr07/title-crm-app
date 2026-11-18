import { NAVPERM } from '@/data/org'
import { companyStore } from '@/domain/company/companyStore'
import type { Person, Role } from '@/data/types'
import { NAV, type NavGroup } from '@/shared/lib/navMenu'
import { createStore, useStore } from '@/shared/lib/store'
import { holdPersistence } from '@/shared/lib/persisted'
import { denied } from '@/domain/auth/capWords'
import { OWNER_GRANTS, isPermission, widest, type Grants } from '@/domain/auth/grants'
import type { PermissionScope } from '@/domain/auth/registry'
import { now } from '@/shared/lib/clock'
import { iso } from '@/shared/lib/format'

export type Actor = Pick<Person, 'id' | 'r'>

export type Saved = { id: string; refused: null } | { id: null; refused: string }

const NO_ROLE: Role = { id: '', n: '—', desc: '', p: [] }

export const roleOf = (roleId: string): Role => {
  const roles = companyStore.get().roles
  return roles.find((r) => r.id === roleId) ?? roles[0] ?? NO_ROLE
}

export const roleName = (roleId: string) => roleOf(roleId).n

export const OWNER_ROLE = 'admin'

export const roleGrants = (r: Role): Grants => (r.id === OWNER_ROLE ? OWNER_GRANTS : ((r.g ?? {})))

export function secondRoleOf(personId: string | undefined) {
  const s = personId ? companyStore.get().second?.[personId] : undefined
  if (!s || (s.until && s.until < iso(now()))) return undefined
  const role = companyStore.get().roles.find((r) => r.id === s.r)
  return role ? { ...s, role } : undefined
}

const rolesOf = (person: Pick<Person, 'r'> & { id?: string }): Role[] => {
  const extra = secondRoleOf(person.id)?.role
  return extra ? [roleOf(person.r), extra] : [roleOf(person.r)]
}

export function unionGrants(roles: readonly Role[]): Grants {
  const out: Grants = {}
  for (const r of roles) {
    for (const [k, sc] of Object.entries(roleGrants(r)) as [keyof Grants, PermissionScope][]) {
      const w = widest(out[k], sc)
      if (w) out[k] = w
    }
  }
  return out
}

export const grantsOf = (person: Pick<Person, 'r'> & { id?: string }): Grants => unionGrants(rolesOf(person))

export interface AccessRow {
  k: keyof Grants
  sc: PermissionScope
  from: { n: string; until: string | null }[]
}

export function effectiveAccess(person: Pick<Person, 'r'> & { id?: string }): AccessRow[] {
  const extra = secondRoleOf(person.id)
  const job = roleOf(person.r)
  const sources = [{ role: job, until: null }, ...(extra ? [{ role: extra.role, until: extra.until }] : [])]
  return (Object.entries(grantsOf(person)) as [keyof Grants, PermissionScope][]).map(([k, sc]) => ({
    k,
    sc,
    from: sources.filter((x) => roleGrants(x.role)[k]).map((x) => ({ n: x.role.n, until: x.until })),
  }))
}

const authority = createStore<{ id: string; caps: readonly string[] } | null>(null)

export function setServerAuthority(id: string | null, caps: readonly string[] | null): void {
  const next = id && caps ? { id, caps } : null
  const was = authority.get()
  if (was?.id === next?.id && was?.caps.join() === next?.caps.join()) return
  holdPersistence(next !== null)
  authority.set(next)
}

export const useAuthority = () => useStore(authority)

type Holder = Pick<Person, 'r'> & { id?: string }

const serverFor = (person: Holder) => {
  const a = authority.get()
  return a && person.id === a.id ? a : null
}

export const authorityFor = (person: Holder): 'server' | 'seed' => (serverFor(person) ? 'server' : 'seed')

export function can(person: Holder | undefined, capability: string): boolean {
  if (!person) return false
  const server = serverFor(person)
  if (server) return server.caps.includes(capability)
  return isPermission(capability) ? !!grantsOf(person)[capability] : rolesOf(person).some((r) => r.p.includes(capability))
}

export function refusal(actor: Actor, capability: string, doing: string): string | null {
  if (can(actor, capability)) return null
  return denied(doing, capability, serverFor(actor) ? 'the server has not given it to your account' : `the ${roleName(actor.r)} role does not have it`)
}

export const STAFF_CAPABILITY = 'people'

const permOf = (k: string) => companyStore.get().perms.find((p) => p.k === k)

const mayGrant = (actor: Pick<Person, 'r'>, k: string): boolean =>
  !permOf(k)?.never && (can(actor, k) || permOf(k)?.sys === false)

const changedBetween = (was: readonly string[], next: readonly string[]): string[] => [
  ...was.filter((k) => !next.includes(k)),
  ...next.filter((k) => !was.includes(k)),
]

export function grantRefusal(actor: Actor, was: readonly string[], next: readonly string[]): string | null {
  const k = [...changedBetween(was, next), ...was, ...next].find((x) => !mayGrant(actor, x))
  if (k === undefined) return null
  if (permOf(k)?.never) return `“${k}” is not available to any role, by design.`
  return `Granting or taking away “${k}” needs you to hold it yourself, and the ${roleName(actor.r)} role does not. A company admin can make this change.`
}

export const staffRefusal = (actor: Actor): string | null =>
  refusal(actor, STAFF_CAPABILITY, 'Changing staff records, roles or departments')

export function visibleNav(person: Person | undefined): NavGroup[] {
  const has = (k: string) => can(person, k)
  return NAV.map((g) => ({
    ...g,
    t: g.t.map((item) => (item[1] === 'attend' && !has('attendance.view') ? (['My attendance', item[1], item[2]] as typeof item) : item)).filter((item) => {
      const route = item[1]
      if (route === 'attend') return true
      if (route === 'team') return mayVisit(person, route)
      if (route === 'mywork') return !has('all') || !!person?.dep.length
      if (route === 'myperf') return !!person?.dep.length
      if (route === 'mypay') return !has('pricing')
      if (route === 'dash') return has('all')
      const need = NAVPERM[route]
      return !need || has(need)
    }),
  })).filter((g) => g.t.length > 0)
}

export const routeNeeds = (route: string): string | null => NAVPERM[route] ?? null

const checksAStage = (person: Person | undefined): boolean =>
  !!person && (serverFor(person) ? can(person, 'quality.rate') : person.dep.some((n) => companyStore.get().depts.some((d) => d.n === n && d.qc)))

export function visitable(has: (capability: string) => boolean, route: string, checks = () => has('quality.rate')): boolean {
  if (route === 'dash') return has('all')
  if (route === 'team') return has('assign') || (has('qc') && checks())
  if (route === 'attend') return true
  const need = routeNeeds(route)
  return !need || has(need)
}

export const mayVisit = (person: Person | undefined, route: string): boolean =>
  visitable((k) => can(person, k), route, () => checksAStage(person))

export const decidesOwn = (parties: readonly string[], deciderId: string): boolean =>
  parties.includes(deciderId)

export const OWN_REQUEST = 'That request is yours, so someone else has to decide it.'
