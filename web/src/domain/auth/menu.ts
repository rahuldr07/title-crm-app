import type { Person } from '@/data/types'
import { companyStore } from '@/domain/company/companyStore'
import { authorityFor, can } from './permissions'

export interface MenuWho {
  has: (capability: string) => boolean
  server: boolean
  queue: boolean
  checks: boolean
}

export function whoOf(person: Person | undefined): MenuWho {
  const has = (k: string) => can(person, k)
  const server = !!person && authorityFor(person) === 'server'
  const deps = person?.dep ?? []
  return {
    has,
    server,
    queue: server ? has('assign.own') : deps.length > 0,
    checks: server ? has('quality.rate') : deps.some((n) => companyStore.get().depts.some((d) => d.n === n && d.qc)),
  }
}
