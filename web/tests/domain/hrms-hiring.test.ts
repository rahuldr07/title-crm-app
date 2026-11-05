import { describe, expect, it } from 'vitest'
import { closeCandidate, currentBoard, joinCandidate, moveBack, moveCandidate, reopenCandidate, stageMoveRefusal } from '@/features/hrms/recruitment/hiring'
import { newPerson } from '@/domain/people/people'
import type { Actor } from '@/domain/auth/permissions'
import { must } from './must'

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
