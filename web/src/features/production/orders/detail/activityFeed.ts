export type FeedKind = 'move' | 'note' | 'charge' | 'waiting' | 'rating'
export type FeedFilter = 'all' | 'notes' | 'moves' | 'charges' | 'waiting'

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

export interface FeedEntry {
  id: string
  at: Date
  kind: FeedKind
  who: string | null
  text: string
  quote?: string
  noteId?: string
  charge?: { kind: string; payee: string | null; amount: string }
}

const WAITING_NAMES: readonly string[] = ['Hold', 'Doc Req', 'Fee Approval', 'Eff Date', 'Clarification']

const LOGGED_ELSEWHERE = new Set(['Note added', 'Defect recorded', 'Cost added'])
const SYSTEM = new Set(['system', ''])

export function eventKind(what: string, waiting: readonly string[] = WAITING_NAMES, detail = ''): FeedKind {
  if (/ rated$/.test(what)) return 'rating'
  if (what === 'Charge removed') return 'charge'
  const to = what.startsWith('Moved to ') ? what.slice('Moved to '.length) : what === 'Stage edited' ? (detail.split(' · ')[0] ?? '') : ''
  return waiting.includes(to) ? 'waiting' : 'move'
}

const SHOWN: Record<FeedFilter, readonly FeedKind[]> = {
  all: ['move', 'note', 'charge', 'waiting', 'rating'],
  notes: ['note'],
  moves: ['move', 'waiting', 'rating'],
  charges: ['charge'],
  waiting: ['waiting'],
}

export function activityFeed(
  events: readonly FeedEvent[],
  notes: readonly FeedNote[],
  costs: readonly FeedCost[],
  filter: FeedFilter,
  waiting: readonly string[] = WAITING_NAMES,
): FeedEntry[] {
  const moves = events
    .filter((e) => !LOGGED_ELSEWHERE.has(e.what))
    .map(
      (e, i): FeedEntry => ({
        id: `e${i}`,
        at: e.at,
        kind: eventKind(e.what, waiting, e.detail),
        who: SYSTEM.has(e.by) ? null : e.by,
        text: [e.what, e.detail].filter(Boolean).join(' · '),
      }),
    )
  const said = notes.map((n): FeedEntry => ({ id: `n-${n.id}`, at: n.at, kind: 'note', who: n.by, text: 'added a note', quote: n.text, noteId: n.id }))
  const charged = costs.map(
    (c): FeedEntry => ({
      id: `c-${c.id}`,
      at: c.at,
      kind: 'charge',
      who: c.by,
      text: `recorded a charge: ${[c.kind, c.payee, c.amount].filter(Boolean).join(' · ')}`,
      charge: { kind: c.kind, payee: c.payee, amount: c.amount },
    }),
  )
  const shown = SHOWN[filter]
  return [...moves, ...said, ...charged]
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => shown.includes(e.kind))
    .sort((a, b) => +b.e.at - +a.e.at || b.i - a.i)
    .map(({ e }) => e)
}
