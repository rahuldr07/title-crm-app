import { describe, expect, it } from 'vitest'
import { deskSort, deskTone, deskWords, needsALook, overCheckpoint, stageSummary, teamCounts, teamView, timeSummary } from '@/domain/orders/desk'
import type { DeskPerson } from '@/domain/orders/desk.api'

const NOW = new Date('2026-11-17T08:00:00Z')

const person = (over: Partial<DeskPerson> = {}): DeskPerson => ({
  account_id: 'a1',
  name: 'Uma Sankar',
  department_ids: ['d1'],
  state: 'waiting',
  working: null,
  last_action_at: null,
  last_action: null,
  to_do: 2,
  behind: 0,
  finished_today: 1,
  ...over,
})

const work = (checkpoint: string | null) => ({ order_id: 'o1', number: 'ORD-1', address: '1 Main St, Town', stage: 'search', since: '2026-11-17T07:30:00Z', checkpoint_at: checkpoint })

describe('the work desk', () => {
  it('names every state in plain words', () => {
    expect((['working', 'idle', 'waiting', 'done', 'off', 'leave'] as const).map(deskWords)).toEqual(['Working', 'Idle', 'Between orders', 'Done for today', 'Off shift', 'On leave'])
  })

  it('marks work past its checkpoint as over, and only while working', () => {
    expect(overCheckpoint(person({ state: 'working', working: work('2026-11-17T07:59:00Z') }), NOW)).toBe(true)
    expect(overCheckpoint(person({ state: 'working', working: work('2026-11-17T09:00:00Z') }), NOW)).toBe(false)
    expect(overCheckpoint(person({ state: 'working', working: work(null) }), NOW)).toBe(false)
  })

  it('needs a look when idle or working past the checkpoint', () => {
    expect(needsALook(person({ state: 'idle' }), NOW)).toBe(true)
    expect(needsALook(person({ state: 'working', working: work('2026-11-17T07:00:00Z') }), NOW)).toBe(true)
    expect(needsALook(person({ state: 'working', working: work('2026-11-17T09:00:00Z') }), NOW)).toBe(false)
    expect(needsALook(person({ state: 'off' }), NOW)).toBe(false)
  })

  it('tones working green, idle amber and over-checkpoint red', () => {
    expect(deskTone(person({ state: 'working', working: work('2026-11-17T09:00:00Z') }), NOW)).toBe('ok')
    expect(deskTone(person({ state: 'idle' }), NOW)).toBe('warn')
    expect(deskTone(person({ state: 'working', working: work('2026-11-17T07:00:00Z') }), NOW)).toBe('bad')
    expect(deskTone(person({ state: 'off' }), NOW)).toBeUndefined()
  })

  it('puts the ones needing a look first, then whoever is working, then by name', () => {
    const rows = [
      person({ account_id: 'z', name: 'Zed', state: 'off' }),
      person({ account_id: 'w', name: 'Wes', state: 'working', working: work('2026-11-17T09:00:00Z') }),
      person({ account_id: 'i', name: 'Ira', state: 'idle' }),
      person({ account_id: 'a', name: 'Abe', state: 'done' }),
    ]
    expect(deskSort(rows, NOW).map((p) => p.name)).toEqual(['Ira', 'Wes', 'Abe', 'Zed'])
  })
})

describe('time on orders', () => {
  it('adds the spans up and lists the stages longest first', () => {
    const rows = [
      { person_id: 'a', stage: 'search', seconds: 3600, spans: 2, orders: 2 },
      { person_id: 'a', stage: 'search_qc', seconds: 5400, spans: 1, orders: 1 },
    ]
    expect(timeSummary(rows, 'a')).toEqual({ seconds: 9000, orders: 3, stages: [['Search QC', 5400], ['Search', 3600]] })
    expect(timeSummary([], 'a')).toEqual({ seconds: 0, orders: 0, stages: [] })
  })

  it('counts only the person asked for, even when the server sent the whole team', () => {
    const rows = [
      { person_id: 'me', stage: 'search', seconds: 600, spans: 1, orders: 1 },
      { person_id: 'lead-sees-this', stage: 'search', seconds: 99999, spans: 9, orders: 9 },
    ]
    expect(timeSummary(rows, 'me').seconds).toBe(600)
  })
})

describe('where the work is, stage by stage', () => {
  const departments = [
    { id: 'd1', name: 'Search' },
    { id: 'd2', name: 'Typing' },
  ]
  const people = [
    person({ account_id: 'a1', name: 'Uma Sankar', state: 'working', working: work('2026-11-17T09:00:00Z') }),
    person({ account_id: 'a2', name: 'Ravi Kumar', state: 'working', working: work('2026-11-17T07:00:00Z') }),
    person({ account_id: 'a3', name: 'Asha Devi', state: 'idle' }),
    person({ account_id: 'a4', name: 'Pavan Kumar', state: 'idle', department_ids: ['d2'] }),
    person({ account_id: 'a5', name: 'Mala R', state: 'off' }),
  ]
  const tiles = stageSummary(people, departments, NOW)

  it('gives one tile per stage in the order work flows', () => expect(tiles.map((t) => t.label)).toEqual(['Search', 'Search QC', 'Typing', 'Typing QC', 'RTS']))

  it('names who is working a stage and counts who is past the checkpoint', () =>
    expect(tiles[0]).toEqual({ stage: 'search', label: 'Search', working: ['Uma Sankar', 'Ravi Kumar'], over: 1, idle: 1 }))

  it('counts an idle person on the stage their department is named for', () => expect(tiles[2]).toEqual({ stage: 'typing', label: 'Typing', working: [], over: 0, idle: 1 }))

  it('shows a stage nobody is on with nobody working', () => expect(tiles[4]?.working).toEqual([]))
})

describe('the team a QC checks', () => {
  const team = [
    person({ account_id: 't1', name: 'Uma Sankar', state: 'working', working: work('2026-11-17T09:00:00Z'), finished_today: 2 }),
    person({ account_id: 't2', name: 'Karthik V', state: 'working', working: work('2026-11-17T08:30:00Z'), finished_today: 3 }),
    person({ account_id: 't3', name: 'Lokesh R', state: 'idle', last_action_at: '2026-11-17T07:15:00Z', finished_today: 1 }),
    person({ account_id: 't4', name: 'Sathya Moorthy', state: 'working', working: work('2026-11-17T07:00:00Z'), finished_today: 0 }),
    person({ account_id: 't5', name: 'Mala R', state: 'off', finished_today: 0 }),
  ]

  it('counts who is working, who needs a look, who is idle and the stages done today', () =>
    expect(teamCounts(team, NOW)).toEqual({ working: 3, look: 2, idle: 1, doneToday: 6 }))

  it('lists the ones needing a look in desk order', () => expect(teamView(team, 'look', NOW).map((p) => p.name)).toEqual(['Lokesh R', 'Sathya Moorthy']))

  it('puts the ones needing a look first in every view', () => {
    expect(teamView(team, 'all', NOW).map((p) => p.name)).toEqual(['Lokesh R', 'Sathya Moorthy', 'Karthik V', 'Uma Sankar', 'Mala R'])
    expect(teamView(team, 'working', NOW).map((p) => p.name)).toEqual(['Sathya Moorthy', 'Karthik V', 'Uma Sankar'])
    expect(teamView(team, 'idle', NOW).map((p) => p.name)).toEqual(['Lokesh R'])
  })

  it('counts nothing on an empty team', () => expect(teamCounts([], NOW)).toEqual({ working: 0, look: 0, idle: 0, doneToday: 0 }))
})
