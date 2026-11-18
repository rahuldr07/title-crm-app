import { describe, expect, it } from 'vitest'
import { nextStep } from '@/domain/orders/nextStep'
import { JP, LEAD, NOW, SATHYA, keys, orderAt, viewer } from './stepOrder'

describe('nextStep for a lead when a rating holds Move on', () => {
  const rated = { ratingRequired: true, rateOpensQc: true }
  const server = { ratingRequired: true }

  it('offers rate and pass to a lead with quality.rate while nobody holds the QC stage', () => {
    const o = orderAt('sq', { holder: null, worked: { search: SATHYA } })
    const s = nextStep(o, viewer(LEAD, ['orders.move', 'quality.rate']), NOW, rated)
    expect(s.kind).toBe('lead')
    expect(s.actions.find((a) => a.key === 'rate-pass')).toMatchObject({ label: 'Rate & pass to Typing', why: null, primary: true })
    expect(s.actions.find((a) => a.key === 'move-on')?.why).toMatch(/Search has no rating yet/)
    expect(keys(s)).toEqual(['rate-pass', 'move-on', 'move-to'])
  })

  it('on the server, offers it only once the QC stage is open, never what the server refuses', () => {
    const lead = viewer(LEAD, ['orders.move', 'quality.rate'])
    expect(keys(nextStep(orderAt('sq', { holder: null, worked: { search: SATHYA } }), lead, NOW, server))).not.toContain('rate-pass')
    const open = orderAt('sq', { holder: null, working: true, worked: { search: SATHYA } })
    expect(nextStep(open, lead, NOW, server).actions.find((a) => a.key === 'rate-pass')).toMatchObject({ why: null, primary: true })
  })

  it('leaves the rating to the QC holder when there is one', () => {
    const o = orderAt('sq', { holder: JP, worked: { search: SATHYA } })
    expect(keys(nextStep(o, viewer(LEAD, ['orders.move', 'quality.rate']), NOW, rated))).not.toContain('rate-pass')
  })

  it('offers nothing to rate without quality.rate, or once the stage is rated', () => {
    const o = orderAt('sq', { holder: null, worked: { search: SATHYA } })
    expect(keys(nextStep(o, viewer(LEAD, ['orders.move']), NOW, rated))).not.toContain('rate-pass')
    const done = { ratingRequired: true, rated: { search: { score: 4, by: 'JP Ramesh' } } }
    expect(keys(nextStep(o, viewer(LEAD, ['orders.move', 'quality.rate']), NOW, done))).not.toContain('rate-pass')
  })

  it('never lets a lead rate the stage they worked', () => {
    const o = orderAt('sq', { holder: null, worked: { search: LEAD } })
    expect(keys(nextStep(o, viewer(LEAD, ['orders.move', 'quality.rate']), NOW, rated))).not.toContain('rate-pass')
  })
})
