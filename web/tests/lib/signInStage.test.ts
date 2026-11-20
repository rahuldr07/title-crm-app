import { describe, expect, it } from 'vitest'
import { nextStage } from '@/features/auth/sign-in/signInFlow'

describe('the stage after the emailed code', () => {
  it('tells enrolling a second step from entering one', () => {
    expect(nextStage('enrol_second_factor', 'a@b.c')).toEqual({ kind: 'factor', enrol: true })
    expect(nextStage('second_factor', 'a@b.c')).toEqual({ kind: 'factor' })
  })
})
