import { describe, expect, it } from 'vitest'
import { activityFeed, eventKind, type FeedCost, type FeedEvent, type FeedNote } from '@/features/production/orders/detail/activityFeed'

const at = (h: number) => new Date(2026, 10, 17, h, 0)
const WAITING = ['Hold', 'Doc Req', 'Fee Approval', 'Eff Date', 'Clarification']

const events: FeedEvent[] = [
  { at: at(9), by: 'system', what: 'Order received', detail: 'MGR · LIEN' },
  { at: at(11), by: 'Sathya Moorthy', what: 'Search finished', detail: 'Handed to Search QC — JP Ramesh' },
  { at: at(12), by: 'Ashok S', what: 'Moved to Doc Req', detail: 'Need the vesting deed' },
  { at: at(13), by: 'JP Ramesh', what: 'Search rated', detail: '4' },
  { at: at(14), by: 'Sathya Moorthy', what: 'Note added', detail: 'Two parcels share this address.' },
  { at: at(14), by: 'Sathya Moorthy', what: 'Cost added', detail: 'County copy fee' },
]
const notes: FeedNote[] = [{ id: 'n1', at: at(14), by: 'Sathya Moorthy', text: 'Two parcels share this address.' }]
const costs: FeedCost[] = [{ id: 'c1', at: at(10), by: 'Sathya Moorthy', kind: 'County copy fee', payee: 'Cambria County Recorder', amount: '$4.50' }]

describe('eventKind', () => {
  it('reads a move into a waiting status as waiting, a rating as a rating, anything else as a move', () => {
    expect(eventKind('Moved to Doc Req', WAITING)).toBe('waiting')
    expect(eventKind('Stage edited', WAITING, 'Hold · Client asked us to wait')).toBe('waiting')
    expect(eventKind('Search rated', WAITING)).toBe('rating')
    expect(eventKind('QC rated', WAITING)).toBe('rating')
    expect(eventKind('Search finished', WAITING)).toBe('move')
  })
})

describe('activityFeed', () => {
  it('lists everything newest first, a note and a charge once each', () => {
    const feed = activityFeed(events, notes, costs, 'all', WAITING)
    expect(feed.map((e) => e.kind)).toEqual(['note', 'rating', 'waiting', 'move', 'charge', 'move'])
    expect(feed.map((e) => +e.at)).toEqual([...feed.map((e) => +e.at)].sort((a, b) => b - a))
  })

  it('a charge entry carries its kind, payee and amount', () => {
    const [charge] = activityFeed(events, notes, costs, 'charges', WAITING)
    expect(charge).toMatchObject({ kind: 'charge', who: 'Sathya Moorthy', charge: { kind: 'County copy fee', payee: 'Cambria County Recorder', amount: '$4.50' } })
    expect(charge?.text).toBe('recorded a charge: County copy fee · Cambria County Recorder · $4.50')
  })

  it('leaves the payee out of the line when there is none', () => {
    const [charge] = activityFeed([], [], [{ ...costs[0]!, payee: null }], 'all', WAITING)
    expect(charge?.text).toBe('recorded a charge: County copy fee · $4.50')
  })

  it('a note is quoted with its author', () => {
    const [note] = activityFeed(events, notes, costs, 'notes', WAITING)
    expect(note).toMatchObject({ kind: 'note', who: 'Sathya Moorthy', text: 'added a note', quote: 'Two parcels share this address.', noteId: 'n1' })
  })

  it('filters to notes, moves, charges and waiting', () => {
    expect(activityFeed(events, notes, costs, 'notes', WAITING).map((e) => e.kind)).toEqual(['note'])
    expect(activityFeed(events, notes, costs, 'moves', WAITING).map((e) => e.kind)).toEqual(['rating', 'waiting', 'move', 'move'])
    expect(activityFeed(events, notes, costs, 'charges', WAITING).map((e) => e.kind)).toEqual(['charge'])
    expect(activityFeed(events, notes, costs, 'waiting', WAITING).map((e) => e.kind)).toEqual(['waiting'])
  })

  it('a move names who did it and keeps the detail as its line', () => {
    const waiting = activityFeed(events, notes, costs, 'waiting', WAITING)[0]
    expect(waiting).toMatchObject({ who: 'Ashok S · Moved to Doc Req', what: 'Need the vesting deed' })
    const received = activityFeed(events, [], [], 'all', WAITING).at(-1)
    expect(received).toMatchObject({ who: 'Order received', what: 'MGR · LIEN' })
  })

  it('an empty order has an empty feed', () => {
    expect(activityFeed([], [], [], 'all', WAITING)).toEqual([])
  })
})
