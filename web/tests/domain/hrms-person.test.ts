import { describe, expect, it } from 'vitest'
import { capacityNote, contactRows, ownStanding } from '@/features/configure/people/detail/personDetail'
import { standing as standingOf } from '@/domain/quality/standing'

const standing = (q: number, vsPeers: number, team: number) => standingOf(q, 30, { vsPeers, ratio: 1.2 }, team)

const person = { mob: '+91 98450 11111', e: 'pd@keystoneabstract.com', addr: '12 MG Road' }

describe('what a colleague may read of someone’s contact details', () => {
  it('keeps the mobile and address for the person or anyone who manages staff', () => {
    expect(contactRows(person, true).map(([k]) => k)).toEqual(['Mobile', 'Email', 'Address'])
  })

  it('shows only the work email to a colleague, as the server does', () => {
    expect(contactRows(person, false)).toEqual([['Email', 'pd@keystoneabstract.com']])
  })
})

describe('a person reading their own standing', () => {
  it('is spoken to, never warned about in the third person or in danger red', () => {
    const own = ownStanding(standing(4.5, -20, 4.9))
    expect(own[1]).toBe('r')
    expect(own[2]).toMatch(/^Your /)
    expect(own[2]).not.toMatch(/\btheir\b|the one to look at/i)
  })

  it('keeps the good news as it is', () => {
    expect(ownStanding(standing(4.95, 0, 4.9))).toEqual(['Fast and clean', 'v', 'You hit the time budget and the quality bar.'])
  })

  it('speaks to the person for each of the four standings', () => {
    for (const [q, v] of [[4.95, -20], [4.5, 0], [4.5, -20]] as const) expect(ownStanding(standing(q, v, 4.9))[2]).toMatch(/^Your |^You /)
  })
})

describe('capacity for someone away today', () => {
  const work = { carried: 9, given: 0, room: 5 }

  it('says the engine passes them over and drops the room left', () => {
    const note = capacityNote(work, 'leave', false)
    expect(note).toBe('On leave today, so the engine passes them over. The 9 carried in from earlier days wait for them.')
    expect(note).not.toMatch(/more before/)
  })

  it('counts room left for someone available', () => {
    expect(capacityNote(work, 'ok', false)).toBe('9 carried in from earlier days and 0 given today. 5 more before the engine stops offering them work.')
  })

  it('speaks to the person on their own page', () => {
    expect(capacityNote({ ...work, room: 0 }, 'ok', true)).toBe('9 carried in from earlier days and 0 given today. At target, so the engine will not give you anything else today.')
  })
})
