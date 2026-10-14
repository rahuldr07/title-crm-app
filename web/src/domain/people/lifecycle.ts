import type { Person } from '@/data/types'

export type Lifecycle = 'active' | 'on_notice' | 'left'

export const lifecycleOf = (p: Pick<Person, 'srv' | 'active'>): Lifecycle => p.srv?.status ?? (p.active === false ? 'left' : 'active')

export interface Moves {
  invite: boolean
  role: boolean
  notice: boolean
  leave: boolean
  reactivate: boolean
}

export function movesFor(p: Pick<Person, 'srv' | 'active'>): Moves {
  const status = lifecycleOf(p)
  const account = !!p.srv?.accountId
  return {
    invite: status !== 'left' && !account,
    role: status !== 'left' && account,
    notice: status === 'active',
    leave: status !== 'left',
    reactivate: status !== 'active',
  }
}

export function leaveProblem(left: string, joined: string): string | null {
  if (!left) return 'Choose the last working day.'
  if (left < joined) return 'They cannot leave before they joined.'
  return null
}
