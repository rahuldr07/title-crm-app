export type FeedKind = 'move' | 'note' | 'charge' | 'waiting' | 'rating'

export interface FeedEvent {
  at: Date
  by: string
  what: string
  detail: string
}

export interface FeedNote {
  id: string
  at: Date
  by: string
  text: string
  mine?: boolean
}

export interface FeedCost {
  id: string
  at: Date
  by: string
  kind: string
  payee: string | null
  amount: string
  billable?: boolean
}

const WAITING_NAMES: readonly string[] = ['Hold', 'Doc Req', 'Fee Approval', 'Eff Date', 'Clarification']


export function eventKind(what: string, waiting: readonly string[] = WAITING_NAMES, detail = ''): FeedKind {
  if (/ rated$/.test(what)) return 'rating'
  if (what === 'Charge removed') return 'charge'
  const to = what.startsWith('Moved to ') ? what.slice('Moved to '.length) : what === 'Stage edited' ? (detail.split(' · ')[0] ?? '') : ''
  return waiting.includes(to) ? 'waiting' : 'move'
}
