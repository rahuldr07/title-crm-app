import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchDraft, type IntakeEvent, type WireDraft } from '@/domain/intake/intake.api'
import { canRetry, problemLine, stepLine } from '@/domain/intake/history'
import { seedDrafts } from '@/domain/intake/seedDrafts'
import { seedHistory } from '@/domain/intake/seedHistory'
import { chipOf } from '@/domain/intake/takeIn'
import { dismissReason } from '@/features/production/orders/inbox/draftText'

const event = (step: string, result: IntakeEvent['result'] = 'done', detail: Record<string, unknown> = {}, by: string | null = null): IntakeEvent => ({ at: '2026-08-03T12:00:00Z', step, result, detail, by })
const draft = seedDrafts(new Date('2026-08-03T12:00:00Z'))[0] as WireDraft
const unread = { ...draft, readings: {}, missing: ['product_id'] }

describe('the one-press dismiss reason', () => {
  it('says a cancel with no matching order has none, and keeps the other reasons', () => {
    expect(dismissReason('cancel', false)).toBe('Cancel request, no matching order')
    expect(dismissReason('cancel', true)).toBe('Cancel request, handled on the order')
    expect(dismissReason('question', false)).toBe('A question, not an order')
    expect(dismissReason('not_order', true)).toBe('Not an order')
  })
})

describe('a line of a row’s history', () => {
  it('says what was received and warns when files were not kept', () => {
    expect(stepLine(event('received', 'done', { attachments: 2, dropped: 0 }), 'Harbor Title')).toEqual({ text: 'Received from Harbor Title, 2 files kept', tone: 'ok' })
    expect(stepLine(event('received', 'done', { attachments: 1, dropped: 1 }))).toEqual({ text: 'Received, 1 file kept, 1 not kept', tone: 'warn' })
  })

  it('names who did it and what they changed', () => {
    expect(stepLine(event('changed', 'done', { fields: ['client_id', 'property_street'] }, 'Asha Rao')).text).toContain('Changed by Asha Rao')
    expect(stepLine(event('changed', 'done', { fields: ['client_id'], forgotten: ['a@b.example'] }, 'Asha Rao')).text).toBe('Changed by Asha Rao: client · address forgotten, it was used for two clients')
    expect(stepLine(event('dismissed', 'done', { reason: 'Spam' }, 'Asha Rao')).text).toBe('Dismissed by Asha Rao: Spam')
    expect(stepLine(event('retried')).text).toBe('Tried again by a person')
  })

  it('says when only the first orders of a mail were read and when a draft came back', () => {
    expect(stepLine(event('read_with_claude', 'done', { fields: 40, orders: 21, kept: 20, kind: 'new_order' })).text).toContain('first 20 of 21 orders read; the rest need a person')
    expect(stepLine(event('read_with_claude', 'done', { fields: 9, orders: 3, kind: 'new_order' })).text).toContain('3 orders')
    expect(stepLine(event('reopened', 'done', { reason: 'Found again on a new reading of this mail.' })).text).toBe('Brought back: found again on a new reading of this mail')
    expect(stepLine(event('reopened', 'done', {}, 'Asha Rao')).text).toBe('Brought back by Asha Rao')
  })

  it('shows a failure as bad and a skipped Claude reading as a warning', () => {
    expect(stepLine(event('read_files', 'failed', { error: 'stopped' }))).toEqual({ text: 'Reading the files failed: the reading stopped', tone: 'bad' })
    expect(stepLine(event('read_with_claude', 'skipped', { reason: 'no key' }))).toEqual({ text: 'Not checked with Claude (not switched on)', tone: 'warn' })
    expect(stepLine(event('read_with_claude', 'skipped', { reason: 'closed' })).tone).toBe('warn')
  })

  it('turns a failure code into plain words', () => {
    const failed = (step: string, detail: Record<string, unknown>) => stepLine(event(step, 'failed', detail)).text
    expect(failed('received', { reason: 'too_large', bytes: 31_457_280 })).toBe('Receiving the mail failed: too large to read (31 MB)')
    expect(failed('received', { reason: 'too_large', bytes: 12_340_000 })).toBe('Receiving the mail failed: too large to read (12 MB)')
    expect(failed('received', { reason: 'too_large', bytes: 2_540_000 })).toBe('Receiving the mail failed: too large to read (2.5 MB)')
    expect(failed('received', { reason: 'too_large' })).toBe('Receiving the mail failed: too large to read')
    expect(failed('received', { reason: 'unreadable' })).toBe('Receiving the mail failed: could not be read')
    expect(failed('read_files', { error: 'stalled' })).toBe('Reading the files failed: the reading stopped')
    expect(failed('read_with_claude', { error: 'no answer' })).toBe('Checking with Claude failed: Claude gave no answer')
    expect(failed('read_with_claude', { error: 'APITimeoutError' })).toBe('Checking with Claude failed: something went wrong')
    expect(failed('read_email', { error: 'LookupError' })).toBe('Reading the email failed: something went wrong')
    expect(failed('read_email', {})).toBe('Reading the email failed')
    expect(failed('received', { reason: 'not_fetched', error: '503' })).toBe('Receiving the mail failed: could not be fetched')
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

  it('is offered for a mail that was not fetched, whatever its history, and not while reading', () => {
    const unfetched = { ...open, problem: 'not_fetched' }
    expect(canRetry(unfetched, [])).toBe(true)
    expect(canRetry(unfetched, [event('received', 'failed', { reason: 'not_fetched' }), event('retried')])).toBe(true)
    expect(canRetry({ ...unfetched, reading: 'reading' }, [])).toBe(false)
  })
})

describe('the chip of a mail that could not be read', () => {
  it('shows the problem before anything else', () => {
    expect(chipOf({ ...unread, problem: 'too_large', reading: 'reading' })).toEqual({ text: 'Couldn’t read: too large', tone: 'r' })
    expect(chipOf({ ...unread, problem: 'unreadable' }).text).toBe('Couldn’t read the mail')
  })

  it('still shows a closed row as closed', () => {
    expect(chipOf({ ...draft, problem: 'too_large', status: 'dismissed' }).text).toBe('Dismissed')
  })
})

describe('the seed history speaks the server’s codes', () => {
  const now = new Date('2026-08-03T12:00:00Z')
  const lines = (id: string) => seedHistory(id, undefined, 'Asha Rao', now).map((e) => stepLine(e).text)

  it('shows the too large mail with its size', () => {
    const big = seedDrafts(now).find((d) => d.problem === 'too_large') as WireDraft
    expect(lines(big.id)).toContain('Receiving the mail failed: too large to read (31 MB)')
    expect(problemLine('too_large', seedHistory(big.id, undefined, 'Asha Rao', now))).toBe('This mail is too large to read (31 MB). Ask the client to send it again.')
  })

  it('shows a Claude timeout as something that went wrong', () => {
    expect(lines('seed-bw-11852')).toContain('Checking with Claude failed: something went wrong')
  })

  it('shows no size when the history has none', () => {
    expect(problemLine('too_large', [])).toBe('This mail is too large to read. Ask the client to send it again.')
    expect(problemLine('unreadable', [])).toBe('This mail could not be read. Ask the client to send it again.')
    expect(problemLine('not_fetched', [])).toBe('The mail could not be fetched from the mail provider. Try again to fetch it.')
  })
})

describe('a step or problem the web does not know yet', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows a default line for an unknown step', () => {
    expect(stepLine(event('sent_to_court'))).toEqual({ text: 'Sent to court done', tone: 'ok' })
    expect(stepLine(event('sent_to_court', 'failed'))).toEqual({ text: 'Sent to court failed', tone: 'bad' })
    expect(stepLine(event('sent_to_court', 'skipped'))).toEqual({ text: 'Sent to court skipped', tone: 'warn' })
  })

  it('shows a default chip and line for an unknown problem', () => {
    expect(chipOf({ ...unread, problem: 'virus_found' })).toEqual({ text: 'Needs a look', tone: 'r' })
    expect(problemLine('virus_found', [])).toBe('This mail needs a look.')
  })

  it('shows the normal chip once a person has filled a mail that could not be read', () => {
    const filled = { ...draft, problem: 'too_large', missing: [], readings: {} }
    expect(chipOf(filled)).toEqual(chipOf({ ...draft, problem: null, missing: [], readings: {} }))
    expect(chipOf({ ...filled, ...unread, problem: 'too_large' }).text).toBe('Couldn’t read: too large')
  })

  it('accepts them in what the server sends', async () => {
    const body = { ...draft, problem: 'virus_found', text_body: null, history: [event('sent_to_court')] }
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } }))))
    const got = await fetchDraft(draft.id)
    expect(got.problem).toBe('virus_found')
    expect(got.history[0]?.step).toBe('sent_to_court')
  })
})
