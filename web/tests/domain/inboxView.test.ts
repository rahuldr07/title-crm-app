import { describe, expect, it } from 'vitest'
import { withoutRepeats } from '@/features/production/orders/inbox/draftText'
import { listFold } from '@/features/production/orders/inbox/useListFold'

const step = (name: string, text: string) => ({ e: { step: name }, text })

describe('the inbox history', () => {
  it('drops a check that repeats the last check, across automatic steps', () => {
    const steps = [step('checked', 'Ready to create'), step('read_with_claude', 'Checked with Claude'), step('checked', 'Ready to create')]
    expect(withoutRepeats(steps).map((s) => s.text)).toEqual(['Ready to create', 'Checked with Claude'])
  })

  it('keeps a check after a person changed something, and a check that says something new', () => {
    const steps = [step('checked', 'Ready to create'), step('changed', 'Changed by Ann'), step('checked', 'Ready to create'), step('checked', '1 to check: parcel no.')]
    expect(withoutRepeats(steps)).toHaveLength(4)
  })
})

describe('when the inbox mail list folds', () => {
  const rem = 16

  it('always shows the list as a strip below 52rem, whatever was kept', () => {
    expect(listFold(700, rem, { roomy: true, shown: false })).toEqual({ rail: false, roomy: true, shown: true })
  })

  it('folds a rail when the form panel would not get its room, and shows it when it would', () => {
    expect(listFold(1021, rem, null)).toMatchObject({ rail: true, roomy: false, shown: false })
    expect(listFold(1600, rem, null)).toMatchObject({ rail: true, roomy: true, shown: true })
  })

  it('keeps a person choice only in the width class it was made in', () => {
    expect(listFold(1021, rem, { roomy: false, shown: true }).shown).toBe(true)
    expect(listFold(1600, rem, { roomy: false, shown: false }).shown).toBe(true)
  })
})
