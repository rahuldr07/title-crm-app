import { describe, expect, it } from 'vitest'
import { AppError } from '@/shared/lib/errors'
import type { WireStatus } from '@/domain/clients/clients.api'
import { allowedTargets, failureOf, mayCancel, mayReopen, moveTargets, ownTargets, reopenTargets } from '@/domain/orders/orderMoves'

const status = (code: string, kind: WireStatus['kind'], position: number, over: Partial<WireStatus> = {}): WireStatus => ({
  id: code,
  code,
  name: code,
  kind,
  position,
  pauses_clock: kind === 'exception',
  needs_reason: kind === 'exception',
  is_locked: kind === 'terminal',
  ...over,
})

const statuses = [
  status('search', 'main', 1),
  status('search_qc', 'main', 2),
  status('typing', 'main', 3),
  status('hold', 'exception', 4),
  status('doc_req', 'exception', 5),
  status('sent', 'terminal', 6),
  status('canceled', 'terminal', 7),
]

describe('allowedTargets', () => {
  it('offers the next main status, the ones behind it and every exception from a main status', () => {
    expect(allowedTargets({ code: 'search_qc', resume: null }, statuses)).toEqual(['typing', 'search', 'hold', 'doc_req'])
  })

  it('sends the last main status on to sent', () => {
    expect(allowedTargets({ code: 'typing', resume: null }, statuses)[0]).toBe('sent')
  })

  it('puts the status an exception interrupted first, then the other exceptions', () => {
    expect(allowedTargets({ code: 'hold', resume: 'search_qc' }, statuses)).toEqual(['search_qc', 'doc_req'])
  })

  it('offers nothing from a locked or terminal status', () => {
    expect(allowedTargets({ code: 'sent', resume: null }, statuses)).toEqual([])
    expect(allowedTargets({ code: 'canceled', resume: null }, statuses)).toEqual([])
  })

  it('leaves cancelling to the cancel action', () => {
    expect(moveTargets({ code: 'search', resume: null }, [...statuses, status('canceled', 'exception', 9)])).not.toContain('canceled')
  })
})

describe('cancel and reopen', () => {
  it('cancels an open order and never a closed one', () => {
    expect(mayCancel('search', statuses)).toBe(true)
    expect(mayCancel('sent', statuses)).toBe(false)
    expect(mayCancel('canceled', statuses)).toBe(false)
  })

  it('reopens only a sent order, into a main status', () => {
    expect(mayReopen('sent')).toBe(true)
    expect(mayReopen('canceled')).toBe(false)
    expect(reopenTargets(statuses).map((s) => s.code)).toEqual(['search', 'search_qc', 'typing'])
  })
})

describe('failureOf', () => {
  const conflict = (code: string) => new AppError('conflict', 'Someone moved this order after you opened it.', 409, { code })

  it('tells the person someone else moved it, naming the order', () => {
    const f = failureOf(conflict('orders.status_changed'), 'ORD-00002')
    expect(f.stale).toBe(true)
    expect(f.message).toMatch(/Someone else changed ORD-00002/)
    expect(f.message).toMatch(/reloaded/)
  })

  it('treats a version change the same way', () => {
    expect(failureOf(conflict('orders.version_changed'), 'ORD-00002').stale).toBe(true)
  })

  it('keeps other refusals as the server’s sentence, not stale', () => {
    const f = failureOf(new AppError('validation', 'Moving to hold needs a reason.', 422, { code: 'orders.reason_required' }), 'ORD-00002')
    expect(f).toEqual({ stale: false, message: 'Moving to hold needs a reason.' })
    expect(failureOf(conflict('orders.move_not_allowed'), 'x').stale).toBe(false)
  })

  it('says the server could not be reached for anything else', () => {
    expect(failureOf(new Error('x'), 'x').message).toMatch(/could not be reached/)
  })
})

describe('ownTargets', () => {
  const stages = [
    { stage: 'search', assignee: 'me' },
    { stage: 'search_qc', assignee: 'q' },
  ]
  it('gives the holder only the onward step from the stage they hold', () => {
    expect(ownTargets('wip', ['search_qc', 'search', 'hold'], stages, 'me')).toEqual(['search_qc'])
  })
  it('gives nothing to someone else, to nobody signed in, or while the order is in an exception', () => {
    expect(ownTargets('wip', ['search_qc'], stages, 'q')).toEqual([])
    expect(ownTargets('wip', ['search_qc'], stages, null)).toEqual([])
    expect(ownTargets('hold', ['wip', 'doc_req'], stages, 'me')).toEqual([])
  })
})
