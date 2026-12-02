import { describe, expect, it } from 'vitest'
import type { IntakeEvent, WireDraft } from '@/domain/intake/intake.api'
import { canRetry, stepLine } from '@/domain/intake/history'
import { seedDrafts } from '@/domain/intake/seedDrafts'
import { chipOf } from '@/domain/intake/takeIn'

const event = (step: IntakeEvent['step'], result: IntakeEvent['result'] = 'done', detail: Record<string, unknown> = {}, by: string | null = null): IntakeEvent => ({ at: '2026-08-03T12:00:00Z', step, result, detail, by })
const draft = seedDrafts(new Date('2026-08-03T12:00:00Z'))[0] as WireDraft

describe('a line of a row’s history', () => {
  it('says what was received and warns when files were not kept', () => {
    expect(stepLine(event('received', 'done', { attachments: 2, dropped: 0 }), 'Harbor Title')).toEqual({ text: 'Received from Harbor Title, 2 files kept', tone: 'ok' })
    expect(stepLine(event('received', 'done', { attachments: 1, dropped: 1 }))).toEqual({ text: 'Received, 1 file kept, 1 not kept', tone: 'warn' })
  })

  it('names who did it and what they changed', () => {
    expect(stepLine(event('changed', 'done', { fields: ['client_id', 'property_street'] }, 'Asha Rao')).text).toContain('Changed by Asha Rao')
    expect(stepLine(event('dismissed', 'done', { reason: 'Spam' }, 'Asha Rao')).text).toBe('Dismissed by Asha Rao: Spam')
    expect(stepLine(event('retried')).text).toBe('Tried again by a person')
  })

  it('shows a failure as bad and a skipped Claude reading as a warning', () => {
    expect(stepLine(event('read_files', 'failed', { error: 'stopped' }))).toEqual({ text: 'Reading the files failed: stopped', tone: 'bad' })
    expect(stepLine(event('read_with_claude', 'skipped', { reason: 'no key' }))).toEqual({ text: 'Not checked with Claude (not switched on)', tone: 'warn' })
    expect(stepLine(event('read_with_claude', 'skipped', { reason: 'closed' })).tone).toBe('warn')
  })

  it('counts what is left to check', () => {
    expect(stepLine(event('checked', 'done', { missing: ['client_id'], problems: [] }))).toEqual({ text: '1 to check: client', tone: 'warn' })
    expect(stepLine(event('checked', 'done', { missing: [], problems: [], status: 'ready' }))).toEqual({ text: 'Ready to create', tone: 'ok' })
  })
})

describe('trying a row again', () => {
  const open = { status: 'needs_review', problem: null, reading: 'done' } as const

  it('is offered after a failed reading and not after a good one', () => {
    expect(canRetry(open, [event('received'), event('read_files', 'failed')])).toBe(true)
    expect(canRetry(open, [event('read_files', 'failed'), event('retried'), event('read_files')])).toBe(false)
    expect(canRetry(open, [event('received'), event('read_email')])).toBe(false)
  })

  it('is not offered while reading, once closed, or for a mail that cannot be read', () => {
    const failed = [event('read_with_claude', 'failed')]
    expect(canRetry({ ...open, reading: 'reading' }, failed)).toBe(false)
    expect(canRetry({ ...open, status: 'created' }, failed)).toBe(false)
    expect(canRetry({ ...open, problem: 'too_large' }, failed)).toBe(false)
    expect(canRetry({ ...open, problem: 'unreadable' }, failed)).toBe(false)
  })
})

describe('the chip of a mail that could not be read', () => {
  it('shows the problem before anything else', () => {
    expect(chipOf({ ...draft, problem: 'too_large', reading: 'reading' })).toEqual({ text: 'Couldn’t read: too large', tone: 'r' })
    expect(chipOf({ ...draft, problem: 'unreadable' }).text).toBe('Couldn’t read the mail')
  })

  it('still shows a closed row as closed', () => {
    expect(chipOf({ ...draft, problem: 'too_large', status: 'dismissed' }).text).toBe('Dismissed')
  })
})
