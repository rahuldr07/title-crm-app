import type { DraftDecision } from '@/domain/orders/intakeMail'

const WAITING = ['seed-hw-0981', 'seed-bw-11852', 'seed-ks-7714', 'seed-mgr-2345', 'seed-bt-0412-1', 'seed-bt-0412-2', 'seed-q-0415'] as const

const closed = (how: DraftDecision | string | undefined): boolean => typeof how === 'object' && (!!how.order || !!how.dismissed)

export const seedWaiting = (handled: Readonly<Record<string, DraftDecision | string>>): number => WAITING.filter((id) => !closed(handled[id])).length
