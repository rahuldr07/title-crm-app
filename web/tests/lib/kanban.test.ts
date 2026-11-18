import { describe, expect, it } from 'vitest'
import { HANDLED, applyMove, applyMoves, dropTarget, guardMove, isNoMove, keepOrder, laneHolding, laneOf, lanesOf, lanesShown, outcomeOf, place, withMove, withoutMove } from '@/shared/lib/kanban'

const items = [
  { id: 'a', s: 'new' },
  { id: 'b', s: 'new' },
  { id: 'c', s: 'won' },
  { id: 'x', s: 'gone' },
]
const lanes = lanesOf(items, ['new', 'won', 'lost'], (t) => t.id, (t) => t.s)

describe('the board lanes', () => {
  it('groups cards by lane in their given order and drops cards with no lane', () =>
    expect(lanes).toEqual({ new: ['a', 'b'], won: ['c'], lost: [] }))

  it('finds the lane a card or a lane id belongs to', () => {
    expect(laneHolding(lanes, 'c')).toBe('won')
    expect(laneHolding(lanes, 'lost')).toBe('lost')
    expect(laneHolding(lanes, 'nope')).toBeNull()
  })
})

describe('moving a card', () => {
  it('moves a card into another lane at the index given', () =>
    expect(applyMove(lanes, { id: 'a', to: 'won', index: 0 })).toEqual({ new: ['b'], won: ['a', 'c'], lost: [] }))

  it('reorders within a lane', () => expect(applyMove(lanes, { id: 'a', to: 'new', index: 1 })).toEqual({ new: ['b', 'a'], won: ['c'], lost: [] }))

  it('clamps an index past the end and ignores an unknown lane or card', () => {
    expect(applyMove(lanes, { id: 'a', to: 'lost', index: 9 }).lost).toEqual(['a'])
    expect(applyMove(lanes, { id: 'a', to: 'nowhere', index: 0 })).toBe(lanes)
    expect(applyMove(lanes, { id: 'zz', to: 'won', index: 0 })).toBe(lanes)
    expect(applyMove(lanes, null)).toBe(lanes)
  })

  it('drops onto an empty lane at its end, and onto a card at that card’s place', () => {
    expect(dropTarget(lanes, 'a', 'lost')).toEqual({ id: 'a', to: 'lost', index: 0 })
    expect(dropTarget(lanes, 'a', 'c')).toEqual({ id: 'a', to: 'won', index: 0 })
    expect(dropTarget(lanes, 'a', 'b')).toEqual({ id: 'a', to: 'new', index: 1 })
    expect(dropTarget(lanes, 'a', null)).toBeNull()
  })

  it('knows a drop back where the card started is no move', () => {
    expect(isNoMove(lanes, { id: 'a', to: 'new', index: 0 })).toBe(true)
    expect(isNoMove(lanes, { id: 'a', to: 'won', index: 0 })).toBe(false)
  })
})

describe('the move guard', () => {
  it('passes a reorder within the same lane whatever the lane would refuse', () => expect(guardMove('Lost needs a reason.', true)).toBeNull())
  it('refuses a move to another lane with the reason given', () => expect(guardMove('Lost needs a reason.', false)).toBe('Lost needs a reason.'))
  it('allows a move when nothing refuses it', () => expect(guardMove(null, false)).toBeNull())
  it('says where a card sits for the announcement', () => expect(place(0, 3)).toBe('position 1 of 3'))
})

describe('keeping a reorder', () => {
  it('keeps the order the person left a lane in, and appends cards that arrived since', () =>
    expect(keepOrder({ new: ['a', 'b', 'd'], won: ['c'] }, { new: ['b', 'a'], won: ['c', 'gone'] })).toEqual({ new: ['b', 'a', 'd'], won: ['c'] }))
  it('uses the fresh order when nothing was reordered', () => expect(keepOrder(lanes, null)).toBe(lanes))
})

describe('several moves waiting on the server at once', () => {
  it('shows every pending move, not only the last one', () =>
    expect(applyMoves(lanes, [{ id: 'a', to: 'won', index: 0 }, { id: 'b', to: 'lost', index: 0 }])).toEqual({ new: [], won: ['a', 'c'], lost: ['b'] }))

  it('adds and drops a pending move by card', () => {
    const one = withMove({}, { id: 'a', to: 'won', index: 0 })
    const two = withMove(one, { id: 'b', to: 'lost', index: 0 })
    expect(Object.keys(two)).toEqual(['a', 'b'])
    expect(Object.keys(withoutMove(two, 'a'))).toEqual(['b'])
  })
})

describe('what a move answered', () => {
  it('reads a sentence as a refusal', () => expect(outcomeOf('No.')).toEqual({ refused: 'No.' }))

  it('reads a hand-off to a dialog as handled, with no refusal and no undo', () => expect(outcomeOf(HANDLED)).toEqual({ handled: true }))

  it('carries the move’s own undo, and none when the move gave none', () => {
    const undo = () => null
    expect(outcomeOf({ undo })).toEqual({ undo })
    expect(outcomeOf(null)).toEqual({ undo: null })
    expect(outcomeOf(undefined)).toEqual({ undo: null })
  })

  it('reads a question to ask on the card before the move is made', () => expect(outcomeOf({ ask: 'Why is it waiting?' })).toEqual({ ask: 'Why is it waiting?' }))
})

describe('a board in lanes', () => {
  const columns = [{ key: 'search' }, { key: 'typing' }, { key: 'docreq' }, { key: 'hold' }, { key: 'rts' }]
  const board = [
    { key: 'work', label: 'In work', columns: ['search', 'typing', 'rts'] },
    { key: 'waiting', label: 'Waiting', columns: ['docreq', 'hold', 'effdate'] },
  ]

  it('places a Doc Req order in the Waiting lane', () => {
    const order = { id: 'ORD-1', status: 'docreq' }
    expect(laneOf(order.status, board)).toBe('waiting')
    expect(lanesOf([order], ['search', 'docreq'], (o) => o.id, (o) => o.status).docreq).toEqual(['ORD-1'])
  })

  it('knows no lane for a column the board does not name', () => expect(laneOf('sent', board)).toBeNull())

  it('lays each lane out with its own columns in the lane’s order', () =>
    expect(lanesShown(columns, board).map((l) => [l.lane?.key, l.columns.map((c) => c.key)])).toEqual([
      ['work', ['search', 'typing', 'rts']],
      ['waiting', ['docreq', 'hold']],
    ]))

  it('leaves out a lane with no column to show', () =>
    expect(lanesShown([{ key: 'search' }], board).map((l) => l.lane?.key)).toEqual(['work']))

  it('is one unnamed lane holding every column when the board has no lanes', () =>
    expect(lanesShown(columns, undefined)).toEqual([{ lane: null, columns }]))
})
