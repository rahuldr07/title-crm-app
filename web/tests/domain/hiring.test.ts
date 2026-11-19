import { describe, expect, it } from 'vitest'
import { newPerson } from '@/domain/people/people'
import { currentStaff, personById } from '@/domain/people/roster'
import { currentBoard, joinCandidate, joinDraft, moveCandidate, closeCandidate, moveBack, reopenCandidate, stageMoveRefusal, addCandidate, candidateProblems, freeSeats } from '@/features/hrms/recruitment/hiring'
import { must } from './must'
import type { Actor } from '@/domain/auth/permissions'
import type { Person } from '@/data/types'

describe('joining and moving on', () => {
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
})

describe('moving back and closing', () => {
  const ADMIN: Actor = { id: 'hw', r: 'admin' }
  const LEAD: Actor = { id: 'sk', r: 'lead' }
  const AT_OFFER = 'C9101'
  const AT_APPLIED = 'C9102'
  const AT_VERIFICATION = 'C9107'
  const OUT = 'Arun Rao was rejected. Reopen them first.'

  const candidate = (id: string) => must(currentBoard().candidates.find((c) => c.id === id), `candidate ${id}`)
  const rejectArun = () => expect(closeCandidate(ADMIN, AT_APPLIED, 'rejected', ' No right to work ')).toBeNull()

  describe('moving a candidate back', () => {
    it('moves one stage back', () => {
      expect(moveBack(ADMIN, AT_OFFER)).toBeNull()
      expect(candidate(AT_OFFER).stage).toBe('Interview')
    })

    it('refuses the first stage, naming it', () => {
      expect(moveBack(ADMIN, AT_APPLIED)).toBe('Arun Rao is at Applied, the first stage.')
      expect(candidate(AT_APPLIED).stage).toBe('Applied')
    })

    it('needs the people capability', () => {
      expect(moveBack(LEAD, AT_OFFER)).toMatch(/^Changing the hiring board needs/)
      expect(candidate(AT_OFFER).stage).toBe('Offer')
    })
  })

  describe('which drags the board allows', () => {
    it('allows one stage on or one stage back, and nothing further', () => {
      const c = candidate(AT_OFFER)
      expect(stageMoveRefusal(c, 'Verification')).toBeNull()
      expect(stageMoveRefusal(c, 'Interview')).toBeNull()
      expect(stageMoveRefusal(c, 'Applied')).toBe('Candidates move one stage at a time. Deepa Iyer is at Offer, so the stages next to it are Interview and Verification.')
    })
  })

  describe('rejecting or withdrawing a candidate', () => {
    it('needs a reason', () => {
      expect(closeCandidate(ADMIN, AT_APPLIED, 'rejected', '  ')).toBe('A reason. It stays on the candidate’s record.')
      expect(candidate(AT_APPLIED).out).toBeUndefined()
    })

    it('needs the people capability', () => {
      expect(closeCandidate(LEAD, AT_APPLIED, 'rejected', 'No right to work')).toMatch(/^Changing the hiring board needs/)
    })

    it('takes the candidate off the board with the reason, who and when, keeping the stage', () => {
      rejectArun()
      expect(candidate(AT_APPLIED).out).toMatchObject({ k: 'rejected', why: 'No right to work', by: 'Harry Whitfield' })
      expect(candidate(AT_APPLIED).stage).toBe('Applied')
    })

    it('refuses to move, move back, drag or close again someone who is out', () => {
      rejectArun()
      expect(moveCandidate(ADMIN, AT_APPLIED)).toBe(OUT)
      expect(moveBack(ADMIN, AT_APPLIED)).toBe(OUT)
      expect(stageMoveRefusal(candidate(AT_APPLIED), 'Screened')).toBe(OUT)
      expect(closeCandidate(ADMIN, AT_APPLIED, 'withdrew', 'Took another offer')).toBe(OUT)
    })

    it('reopens them at the stage they left from, and only once', () => {
      rejectArun()
      expect(reopenCandidate(ADMIN, AT_APPLIED)).toBeNull()
      expect(candidate(AT_APPLIED).out).toBeUndefined()
      expect(candidate(AT_APPLIED).stage).toBe('Applied')
      expect(reopenCandidate(ADMIN, AT_APPLIED)).toBe('Arun Rao is still in the pipeline.')
    })

    it('records a withdrawal and refuses to join a withdrawn candidate', () => {
      expect(closeCandidate(ADMIN, AT_VERIFICATION, 'withdrew', 'Took another offer')).toBeNull()
      expect(candidate(AT_VERIFICATION).out?.k).toBe('withdrew')
      const out = joinCandidate(ADMIN, AT_VERIFICATION, { ...newPerson(), n: 'Anitha Shetty', e: 'anitha.shetty@keystoneabstract.com' })
      expect(out.refused).toBe('Anitha Shetty withdrew. Reopen them first.')
    })
  })
})

describe('applying and seats', () => {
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
})
