import { describe, expect, it } from 'vitest'
import { leadById } from '@/domain/leads/leads'
import { loseLead, moveLeadOnBoard } from '@/domain/leads/leadWrites'
import { boardStep, stageTotals } from '@/domain/leads/leads.map'
import type { Undo } from '@/shared/lib/kanban'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }
const undoOf = (out: ReturnType<typeof moveLeadOnBoard>): Undo | null => (out && typeof out === 'object' && 'undo' in out ? out.undo : null)

describe('moving a seed lead on the board', () => {
  it('keeps each move’s own flag for its Undo, even after a second move', () => {
    expect(leadById('l1')?.flag).toBe(true)
    const first = undoOf(moveLeadOnBoard(ADMIN, 'l1', 'won'))
    expect(leadById('l1')?.flag).toBe(false)
    undoOf(moveLeadOnBoard(ADMIN, 'l1', 'notnow'))
    expect(first?.()).toBeNull()
    expect(leadById('l1')).toMatchObject({ st: 'contacted', flag: true })
  })
})

describe('losing a seed lead', () => {
  it('refuses Lost without a reason, from the board or any other write', () => {
    expect(moveLeadOnBoard(ADMIN, 'l1', 'lost')).toBe('Say why Vanderbilt American Title was lost, so the reason is on record.')
    expect(loseLead(ADMIN, 'l1', '  ')).toMatch(/^Say why/)
    expect(leadById('l1')?.st).toBe('contacted')
  })

  it('keeps the reason on the lead and in its notes, and drops it when the lead is reopened', () => {
    expect(loseLead(ADMIN, 'l1', 'Chose a cheaper vendor')).toBeNull()
    expect(leadById('l1')).toMatchObject({ st: 'lost', flag: false, lost: 'Chose a cheaper vendor' })
    expect(leadById('l1')?.notes.at(-1)).toMatchObject({ w: 'hw', t: 'Lost: Chose a cheaper vendor' })
    expect(moveLeadOnBoard(ADMIN, 'l1', 'contacted')).toMatchObject({ undo: expect.any(Function) })
    expect(leadById('l1')?.lost).toBeUndefined()
    expect(moveLeadOnBoard(ADMIN, 'l1', 'lost')).toMatch(/^Say why/)
  })
})

describe('moving a server lead on the board', () => {
  const ok = { change: null, win: null }

  it('changes an open stage through the server', () => expect(boardStep('new', 'contacted', ok)).toEqual({ change: 'contacted', from: 'new' }))

  it('opens the win dialog for Won and the lose dialog for Lost, as the lead page does', () => {
    expect(boardStep('interested', 'won', ok)).toEqual({ open: 'win' })
    expect(boardStep('interested', 'lost', ok)).toEqual({ open: 'lose' })
  })

  it('refuses with the reason when the flow cannot run', () => {
    expect(boardStep('new', 'won', { change: null, win: 'No clients.manage.' })).toEqual({ refused: 'No clients.manage.' })
    expect(boardStep('new', 'contacted', { change: 'No leads.manage.', win: null })).toEqual({ refused: 'No leads.manage.' })
    expect(boardStep('won', 'new', ok)).toMatchObject({ refused: expect.stringMatching(/stays closed/) })
  })
})

describe('the column totals', () => {
  it('adds the shown cards only, in whole cents, and leaves out empty columns', () =>
    expect(stageTotals([{ stage: 'new', value: '10.10' }, { stage: 'new', value: '0.20' }, { stage: 'won', value: null }])).toEqual({ new: '10.30' }))
})
