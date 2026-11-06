import { describe, expect, it } from 'vitest'
import { onboarding } from '@/domain/people/onboarding'
import { newPerson } from '@/domain/people/people'
import { personById } from '@/domain/people/roster'
import { must } from './must'

describe('a new joiner’s checklist', () => {
  it('lists every step, open until its record is on file', () => {
    const fresh = { ...newPerson(), n: 'Deepa Shetty', e: 'deepa.shetty@keystoneabstract.com', dep: ['Search QC'], cap: 16, doj: '08/03/2026' }
    const list = must(onboarding(fresh), 'a checklist')
    expect(list.filter((s) => s.done).map((s) => s.k)).toEqual(['login', 'dep', 'doj'])
    expect(list.filter((s) => !s.done).map((s) => s.k)).toEqual(['ctc', 'bank', 'pan', 'uan', 'aadhaar', 'emg'])
  })

  it('counts a placeholder bank account as missing', () => {
    const p = { ...newPerson(), e: 'a@b.com', doj: '08/01/2026', bank: { acct: '00000000000', ifsc: 'XXXX0000000', name: '' } }
    expect(must(onboarding(p), 'a checklist').find((s) => s.k === 'bank')?.done).toBe(false)
  })

  it('is not shown for someone who joined more than 90 days ago', () => {
    expect(onboarding(must(personById('us'), 'Uma'))).toBeNull()
  })
})
