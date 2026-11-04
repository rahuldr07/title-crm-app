import { describe, expect, it } from 'vitest'
import { newPerson } from '@/domain/people/people'
import { currentStaff, personById } from '@/domain/people/roster'
import { currentBoard, joinCandidate, joinDraft, moveCandidate } from '@/features/hrms/recruitment/hiring'
import type { Actor } from '@/domain/auth/permissions'
import type { Person } from '@/data/types'
import { must } from './must'

const ADMIN: Actor = { id: 'hw', r: 'admin' }
const LEAD: Actor = { id: 'sk', r: 'lead' }
const AT_VERIFICATION = 'C9107'
const AT_OFFER = 'C9100'

const candidate = (id: string) => must(currentBoard().candidates.find((c) => c.id === id), `candidate ${id}`)
const recruit = (over: Partial<Person> = {}): Person => ({ ...newPerson(), n: 'Anitha Shetty', e: 'anitha.shetty@keystoneabstract.com', ...over })

describe('moving a candidate along the board', () => {
  it('moves one stage on, short of joining', () => {
    expect(moveCandidate(ADMIN, AT_OFFER)).toBeNull()
    expect(candidate(AT_OFFER).stage).toBe('Verification')
  })

  it('refuses to move anyone into Joined, which only Mark joined may do', () => {
    expect(moveCandidate(ADMIN, AT_VERIFICATION)).toBe('Joining creates a staff record — use Mark joined.')
    expect(candidate(AT_VERIFICATION).stage).toBe('Verification')
  })
})

describe('a recruit joining', () => {
  it('needs the people capability, as the rest of the board does', () => {
    const out = joinCandidate(LEAD, AT_VERIFICATION, recruit())
    expect(out.refused).toMatch(/^Changing the hiring board needs permission to manage staff, roles and departments/)
    expect(candidate(AT_VERIFICATION).stage).toBe('Verification')
  })

  it('refuses someone not yet at Verification, naming where they are', () => {
    const out = joinCandidate(ADMIN, AT_OFFER, recruit({ n: 'Ravi Naidu', e: 'ravi.naidu@keystoneabstract.com' }))
    expect(out.refused).toBe('Only a candidate past Verification can join — Ravi Naidu is at Offer.')
    expect(currentStaff().some((s) => s.n === 'Ravi Naidu')).toBe(false)
  })

  it('passes on the staff record’s own refusal and leaves the candidate where they were', () => {
    const out = joinCandidate(ADMIN, AT_VERIFICATION, recruit({ e: 'not an email' }))
    expect(out.id).toBeNull()
    expect(out.refused).toBeTruthy()
    expect(candidate(AT_VERIFICATION).stage).toBe('Verification')
    expect(candidate(AT_VERIFICATION).staff).toBeUndefined()
  })

  it('writes the staff record and links it to the candidate in one call', () => {
    const out = joinCandidate(ADMIN, AT_VERIFICATION, recruit({ dep: ['Typing'], doj: '08/04/2026' }))
    const id = must(out.id, 'the new staff id')
    expect(personById(id)).toMatchObject({ n: 'Anitha Shetty', dep: ['Typing'], doj: '08/04/2026' })
    expect(candidate(AT_VERIFICATION)).toMatchObject({ stage: 'Joined', staff: id })
  })

  it('refuses a second join, naming the record already made', () => {
    joinCandidate(ADMIN, AT_VERIFICATION, recruit({ n: 'Anitha S' }))
    const out = joinCandidate(ADMIN, AT_VERIFICATION, recruit({ e: 'anitha.s@keystoneabstract.com' }))
    expect(out.refused).toBe('Anitha Shetty already joined as Anitha S.')
    expect(currentStaff().filter((s) => s.n.startsWith('Anitha'))).toHaveLength(1)
  })

  it('starts the form from the candidate, the opening’s department and today in India', () => {
    const c = candidate(AT_VERIFICATION)
    expect(joinDraft(c, currentBoard().openings)).toEqual({ n: 'Anitha Shetty', dep: ['Typing'], doj: '08/04/2026' })
  })
})
