import type { Order } from '@/data/types'
import { AppError } from '@/shared/lib/errors'
import type { WireStatus } from '@/domain/clients/clients.api'

const CANCELED = 'canceled'
const SENT = 'sent'

const byPosition = (a: WireStatus, b: WireStatus): number => a.position - b.position

export function allowedTargets(
  state: { code: string; resume: string | null },
  statuses: readonly WireStatus[],
): string[] {
  const current = statuses.find((s) => s.code === state.code)
  if (!current || current.is_locked || current.kind === 'terminal') return []
  const exceptions = statuses.filter((s) => s.kind === 'exception' && s.code !== current.code).map((s) => s.code)
  if (current.kind === 'exception') return [...(state.resume ? [state.resume] : []), ...exceptions]
  const chain = statuses.filter((s) => s.kind === 'main').sort(byPosition)
  const at = chain.findIndex((s) => s.code === current.code)
  if (at < 0) return exceptions
  const forward = chain[at + 1]?.code ?? SENT
  const backward = chain
    .slice(0, at)
    .reverse()
    .map((s) => s.code)
  return [forward, ...backward, ...exceptions]
}

export const moveTargets = (state: { code: string; resume: string | null }, statuses: readonly WireStatus[]): string[] =>
  allowedTargets(state, statuses).filter((code) => code !== CANCELED)

const HELD_BY: Readonly<Record<string, string>> = { wip: 'search', upload: 'rts' }

export const stageOfStatus = (code: string): string => HELD_BY[code] ?? code

export const ownTargets = (code: string, targets: readonly string[], stages: readonly { stage: string; assignee: string | null }[], me: string | null): string[] =>
  me && stages.some((s) => s.stage === (HELD_BY[code] ?? code) && s.assignee === me) ? targets.slice(0, 1) : []

export interface WorkChoice {
  since: Date | null
  why: string | null
}

export function workChoice(o: Order, stage: string, me: string | null): WorkChoice {
  const row = o.srv?.stages.find((s) => s.stage === stage)
  if (!row || !me || row.assignee !== me) return { since: null, why: 'Only the person who holds this stage can start it.' }
  if (row.workingSince) return { since: row.workingSince, why: null }
  if (stageOfStatus(o.srv?.code ?? '') !== stage) return { since: null, why: 'This order is not on your stage now.' }
  return { since: null, why: null }
}

export const mayCancel = (code: string, statuses: readonly WireStatus[]): boolean => {
  const current = statuses.find((s) => s.code === code)
  return !!current && !current.is_locked && current.kind !== 'terminal'
}

export const mayReopen = (code: string): boolean => code === SENT

export function reopenTargets(statuses: readonly WireStatus[]): WireStatus[] {
  return statuses.filter((s) => s.kind === 'main').sort(byPosition)
}

export interface Failure {
  stale: boolean
  message: string
}

const STALE = new Set(['orders.status_changed', 'orders.version_changed'])

export function failureOf(e: unknown, order: string): Failure {
  if (e instanceof AppError && e.code && STALE.has(e.code)) {
    return {
      stale: true,
      message: `Someone else changed ${order} after you opened it, so your change was not made. It has been reloaded: check where it is now and try again if you still need to.`,
    }
  }
  if (e instanceof AppError) return { stale: false, message: e.message }
  return { stale: false, message: 'The server could not be reached. Try again.' }
}
