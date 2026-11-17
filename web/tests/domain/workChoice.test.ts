import { describe, expect, it } from 'vitest'
import { workChoice } from '@/domain/orders/orderMoves'
import type { Order, ServerStage } from '@/data/types'

const stage = (name: string, assignee: string | null, workingSince: Date | null = null): ServerStage => ({
  stage: name,
  name,
  status: 'assigned',
  checkpoint: null,
  finished: null,
  finishedBy: null,
  assignee,
  workingSince,
})

const order = (code: string, stages: ServerStage[]): Order => ({ id: 'ORD-1', srv: { uuid: 'u1', code, version: 1, resume: null, stages } }) as unknown as Order

describe('workChoice', () => {
  it('offers Start to the holder while the order is on their stage, counting wip as Search', () => {
    expect(workChoice(order('search', [stage('search', 'me')]), 'search', 'me')).toEqual({ since: null, why: null })
    expect(workChoice(order('wip', [stage('search', 'me')]), 'search', 'me')).toEqual({ since: null, why: null })
  })

  it('gives the running mark when the holder is already on it', () => {
    const at = new Date('2026-11-17T05:00:00Z')
    expect(workChoice(order('search', [stage('search', 'me', at)]), 'search', 'me').since).toBe(at)
  })

  it('says why Start is not offered', () => {
    expect(workChoice(order('typing', [stage('search', 'me')]), 'search', 'me').why).toBe('This order is not on your stage now.')
    expect(workChoice(order('search', [stage('search', 'other')]), 'search', 'me').why).toBe('Only the person who holds this stage can start it.')
  })
})
