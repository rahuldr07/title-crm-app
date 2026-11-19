import { describe, expect, it } from 'vitest'
import { commitDraft, draftChanges, unsavedLabel, withDraft } from '@/shared/lib/draft'

const saved = { a: 1, b: 'x', c: true }

describe('a settings draft', () => {
  it('counts only the fields that differ from what is saved', () => {
    expect(draftChanges(saved, { a: 1, b: 'y' })).toEqual(['b'])
    expect(draftChanges(saved, {})).toEqual([])
  })

  it('shows the draft over what is saved', () => expect(withDraft(saved, { c: false })).toEqual({ a: 1, b: 'x', c: false }))

  it('writes every change and leaves nothing when none is refused', () => {
    const wrote: string[] = []
    const out = commitDraft(saved, { a: 2, b: 'y' }, (k, v) => {
      wrote.push(`${String(k)}=${String(v)}`)
      return null
    })
    expect(wrote).toEqual(['a=2', 'b=y'])
    expect(out).toEqual({ left: {}, refused: [], wrote: 2 })
  })

  it('writes the rest past a refusal and keeps only the refused change in the draft', () => {
    const wrote: string[] = []
    const out = commitDraft(saved, { a: 2, b: 'y', c: false }, (k) => {
      wrote.push(String(k))
      return k === 'b' ? 'Not allowed.' : null
    })
    expect(wrote).toEqual(['a', 'b', 'c'])
    expect(out).toEqual({ left: { b: 'y' }, refused: [['b', 'Not allowed.']], wrote: 2 })
  })

  it('keeps every refusal, with its reason', () => {
    const out = commitDraft(saved, { a: 2, b: 'y', c: false }, (k) => (k === 'a' ? null : `No ${String(k)}.`))
    expect(out).toEqual({ left: { b: 'y', c: false }, refused: [['b', 'No b.'], ['c', 'No c.']], wrote: 1 })
  })

  it('names the count in words', () => {
    expect(unsavedLabel(1)).toBe('1 unsaved change')
    expect(unsavedLabel(3)).toBe('3 unsaved changes')
  })
})
