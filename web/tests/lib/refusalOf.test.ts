import { describe, expect, it } from 'vitest'
import { AppError, errorFor, messageFor, refusalOf } from '@/shared/lib/errors'

describe('refusalOf', () => {
  it('takes a 403 inline, with the sentence the server sent', () => {
    expect(refusalOf(errorFor(403, 'This needs the reports.export permission.'))).toBe('This needs the reports.export permission.')
  })

  it('takes a forbidden error without a detail inline, with the fix for it', () => {
    expect(refusalOf(new AppError('forbidden'))).toBe(messageFor('forbidden'))
  })

  it('leaves every other error to the toast', () => {
    for (const e of [errorFor(500, 'The server hit a problem.'), errorFor(409), errorFor(401), new AppError('network'), new Error('Forbidden'), 'Your role does not allow this.']) {
      expect(refusalOf(e)).toBeNull()
    }
  })
})
