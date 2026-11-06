import { describe, expect, it } from 'vitest'
import { addCandidate, candidateProblems, currentBoard, freeSeats, joinCandidate, moveCandidate } from '@/features/hrms/recruitment/hiring'
import { newPerson } from '@/domain/people/people'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

const ADMIN: Actor = { id: 'hw', r: 'admin' }
const LEAD: Actor = { id: 'sk', r: 'lead' }
const opening = (id: string) => must(currentBoard().openings.find((o) => o.id === id), `opening ${id}`)
const hire = (id: string, n: string, e: string) => joinCandidate(ADMIN, id, { ...newPerson(), n, e, dep: ['Search QC'] })

describe('a candidate applying', () => {
  it('lands at Applied on the opening', () => {
    const saved = addCandidate(ADMIN, { job: 'J3', n: ' Meena Rao ', exp: 3, src: 'Referral', note: '' })
    const c = must(currentBoard().candidates.find((x) => x.id === saved.id), 'the new candidate')
    expect(saved.refused).toBeNull()
    expect(c).toMatchObject({ n: 'Meena Rao', job: 'J3', stage: 'Applied', exp: 3, src: 'Referral' })
  })

  it('names what is missing', () => {
    expect(candidateProblems({ job: '', n: ' ', exp: -1, src: '', note: '' }, currentBoard().openings).map((p) => p.field)).toEqual(['n', 'job', 'exp', 'src'])
    expect(addCandidate(ADMIN, { job: 'J9', n: 'Meena', exp: 1, src: 'Naukri', note: '' }).refused).toBe('Choose the opening they applied for.')
  })

  it('needs the people capability', () => {
    expect(addCandidate(LEAD, { job: 'J3', n: 'Meena', exp: 1, src: 'Naukri', note: '' }).refused).toMatch(/^Changing the hiring board needs/)
  })
})

describe('seats on an opening', () => {
  it('counts a joined candidate against the opening, and refuses a join past the last seat', () => {
    expect(freeSeats(opening('J3'), currentBoard().candidates)).toBe(1)
    expect(hire('C9118', 'Deepa Shetty', 'deepa.shetty@keystoneabstract.com').refused).toBeNull()
    expect(freeSeats(opening('J3'), currentBoard().candidates)).toBe(0)

    expect(moveCandidate(ADMIN, 'C9115')).toBeNull()
    const refused = hire('C9115', 'Ravi Pillai', 'ravi.pillai@keystoneabstract.com').refused
    expect(refused).toBe('Search QC reviewer has 1 seat and it is filled. Raise a new opening for another seat before Ravi Pillai can join.')
    expect(must(currentBoard().candidates.find((c) => c.id === 'C9115'), 'Ravi').staff).toBeUndefined()
  })
})
