import { companyStore, keyOf } from '@/domain/company/companyStore'
import { nextId } from '@/shared/lib/ids'
import { OWNER_ROLE, grantRefusal, grantsOf, rewordRefusal, roleGrants, roleName, staffRefusal, type Actor, type Saved } from './permissions'
import { beyondHeld, seedCaps, type Grants } from './grants'
import { PERMISSIONS } from './registry'
import { now } from '@/shared/lib/clock'
import { fmtDate, iso, parseIso } from '@/shared/lib/format'
import { useStoreSlice } from '@/shared/lib/store'
import type { Perm, Role } from '@/data/types'

export const useRoles = (): Role[] => useStoreSlice(companyStore, (c) => c.roles)
const currentRoles = (): Role[] => companyStore.get().roles
export const usePerms = (): Perm[] => useStoreSlice(companyStore, (c) => c.perms)

const ADMIN_FLOOR = ['all', 'people', 'config']

const beyond = (actor: Actor, was: Grants, next: Grants): string | null => {
  const k = beyondHeld(grantsOf(actor), was, next)
  return k
    ? `Giving or taking away “${PERMISSIONS[k].label}” at that scope needs you to hold it that widely yourself, and the ${roleName(actor.r)} role does not. The owner can make this change.`
    : null
}

export function saveRole(actor: Actor, next: Omit<Role, 'id'>, id?: string, reason?: string): Saved {
  const was = id ? currentRoles().find((r) => r.id === id) : undefined
  const owner = id === OWNER_ROLE
  const g = owner || next.g === was?.g ? undefined : (next.g as Grants | undefined)
  const caps = g ? seedCaps(g) : next.p
  const permissions = owner ? [...new Set([...next.p, ...ADMIN_FLOOR])] : [...caps]
  const kept = g ?? (was?.g && seedCaps(was.g).join() === permissions.join() ? was.g : undefined)
  const refused =
    staffRefusal(actor) ??
    (g ? beyond(actor, was ? roleGrants(was) : {}, g) : grantRefusal(actor, was?.p ?? [], permissions))
  if (refused) return { id: null, refused }
  const role = { ...next, p: owner ? (was?.p ?? permissions) : permissions, g: owner ? was?.g : kept, lock: was?.lock }
  const made = id ?? nextId('r', currentRoles().map((r) => r.id))
  companyStore.update((prev) => ({
    ...prev,
    roles: id
      ? prev.roles.map((r) => (r.id === id ? { ...r, ...role } : r))
      : [...prev.roles, { ...role, id: made }],
  }))
  if (reason !== undefined) logRole(actor, made, `${id ? 'Changed' : 'Created'}: ${reason}`)
  return { id: made, refused: null }
}

export function removeRole(actor: Actor, id: string): string | null {
  const r = currentRoles().find((x) => x.id === id)
  const refused = staffRefusal(actor) ?? (r ? grantRefusal(actor, r.p, []) : null)
  if (refused) return refused
  if (!r) return null
  if (r.lock) return `${r.n} is one of the two roles every workspace needs, so it cannot be removed.`
  companyStore.update((prev) => ({
    ...prev,
    roles: prev.roles.filter((x) => x.id !== id),
    second: Object.fromEntries(Object.entries(prev.second ?? {}).filter(([, v]) => v.r !== id)),
    staff: prev.staff.map((s) => (s.r === id ? { ...s, r: 'staff' } : s)),
  }))
  return null
}

export function savePerm(actor: Actor, wording: string, k?: string): string | null {
  const refused = staffRefusal(actor) ?? (k ? rewordRefusal(actor, k) : null)
  if (refused) return refused
  if (k) {
    companyStore.update((prev) => ({ ...prev, perms: prev.perms.map((p) => (p.k === k ? { ...p, n: wording } : p)) }))
  } else {
    let key = keyOf(wording)
    let n = 2
    while (companyStore.get().perms.some((p) => p.k === key)) key = `${keyOf(wording)}${n++}`
    companyStore.update((prev) => ({ ...prev, perms: [...prev.perms, { k: key, n: wording, sys: false }] }))
  }
  return null
}

export function removePerm(actor: Actor, k: string): string | null {
  const refused = staffRefusal(actor)
  if (refused) return refused
  const p = companyStore.get().perms.find((x) => x.k === k)
  if (!p || p.sys) return null
  companyStore.update((prev) => ({
    ...prev,
    perms: prev.perms.filter((x) => x.k !== k),
    roles: prev.roles.map((r) => ({ ...r, p: r.p.filter((x) => x !== k) })),
  }))
  return null
}

const logRole = (actor: Actor, role: string, t: string) =>
  companyStore.update((prev) => ({ ...prev, roleLog: [{ at: now(), by: actor.id, role, t }, ...(prev.roleLog ?? [])] }))

export const useRoleLog = () => useStoreSlice(companyStore, (c) => c.roleLog ?? [])

const roleById = (id: string) => currentRoles().find((r) => r.id === id)

export function setJobRole(actor: Actor, personId: string, roleId: string, reason = ''): string | null {
  const person = companyStore.get().staff.find((s) => s.id === personId)
  const next = roleById(roleId)
  if (!person || !next) return 'That person or role is no longer on file.'
  if (person.r === roleId) return null
  const was = roleById(person.r)
  const owners = companyStore.get().staff.filter((s) => s.r === OWNER_ROLE && s.active !== false)
  if (person.r === OWNER_ROLE && owners.length <= 1)
    return `${person.n} is the only owner, and the company always needs one. Make someone else the owner first.`
  const refused = staffRefusal(actor) ?? beyond(actor, was ? roleGrants(was) : {}, roleGrants(next))
  if (refused) return refused
  companyStore.update((prev) => ({ ...prev, staff: prev.staff.map((s) => (s.id === personId ? { ...s, r: roleId } : s)) }))
  logRole(actor, roleId, `${person.n} given it as their job role${reason ? `: ${reason}` : ''}`)
  if (was) logRole(actor, was.id, `${person.n} moved to ${next.n}${reason ? `: ${reason}` : ''}`)
  return null
}

export function setSecondRole(actor: Actor, personId: string, roleId: string | null, until: string | null, reason = ''): string | null {
  const person = companyStore.get().staff.find((s) => s.id === personId)
  if (!person) return 'That person is no longer on file.'
  const held = companyStore.get().second?.[personId]
  const was = held ? roleById(held.r) : undefined
  const next = roleId ? roleById(roleId) : undefined
  if (roleId && !next) return 'That role is no longer on file.'
  if (roleId === OWNER_ROLE) return 'The Owner role cannot be a second role or end on a date. Make the person the owner as their job role instead.'
  if (roleId && roleId === person.r) return `${person.n} already holds ${next?.n ?? 'that role'} as their job role.`
  if (until && until < iso(now())) return 'That end date has already passed. Pick today or a later day.'
  const refused = staffRefusal(actor) ?? beyond(actor, was ? roleGrants(was) : {}, next ? roleGrants(next) : {})
  if (refused) return refused
  companyStore.update((prev) => {
    const second = { ...prev.second }
    if (roleId) second[personId] = { r: roleId, until, by: actor.id }
    else delete second[personId]
    return { ...prev, second }
  })
  const why = reason ? `: ${reason}` : ''
  if (was && was.id !== roleId) logRole(actor, was.id, `${person.n}'s second role taken away${why}`)
  if (next) logRole(actor, next.id, `${person.n} given it as a second role${until ? ` until ${fmtDate(parseIso(until))}` : ''}${why}`)
  return null
}
