import { describe, expect, it } from 'vitest'
import { wallNow } from '@/shared/lib/clock'
import type { IntakeEvent, WireDraft } from '@/domain/intake/intake.api'
import { stepLine } from '@/domain/intake/history'
import { seedDrafts } from '@/domain/intake/seedDrafts'
import { todayOf } from '@/domain/intake/today'

const skipped = (reason: string): IntakeEvent => ({ at: '2026-08-03T12:00:00Z', step: 'order_created', result: 'skipped', detail: { reason }, by: null })

describe('why a mail was not made into an order by itself', () => {
  it('reads any dotted code as a refusal and a late duplicate in the duplicate words', () => {
    expect(stepLine(skipped('orders.invoiced')).text).toBe('Not created automatically: it was refused')
    expect(stepLine(skipped('permissions.missing')).text).toBe('Not created automatically: it was refused')
    expect(stepLine(skipped('intake.duplicate_order')).text).toBe('Not created automatically: looks like an open order')
    expect(stepLine(skipped('touched')).text).toBe('Not created automatically: changed by a person')
  })
})

describe('the inbox head', () => {
  const clean = (skippedAs: string | null): WireDraft => {
    const base = seedDrafts(wallNow())[0] as WireDraft
    return { ...base, reasons: [], skipped: skippedAs, message: { ...base.message, received_at: wallNow().toISOString() } }
  }
  const counted = (d: WireDraft, paused = false) => Object.fromEntries(todayOf([d], [], true, paused).reasons)

  it('counts a clean waiting draft under the reason the job gave, not under the client switch', () => {
    expect(counted(clean('touched'))).toEqual({ touched: 1 })
    expect(counted(clean('intake.duplicate_order'))).toEqual({ duplicate: 1 })
    expect(counted(clean('orders.invoiced'))).toEqual({ refused: 1 })
  })

  it('still says the client is not switched on, or the company paused, when nothing was skipped', () => {
    expect(counted(clean(null))).toEqual({ off: 1 })
    expect(counted(clean('touched'), true)).toEqual({ paused: 1 })
  })
})
