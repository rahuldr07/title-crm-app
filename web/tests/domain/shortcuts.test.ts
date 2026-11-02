import { afterEach, describe, expect, it, vi } from 'vitest'
import { setSingleKeys, shortcutAllowed, singleKeysOn } from '@/shared/lib/shortcuts'

const blocked = () => {
  throw new DOMException('The operation is insecure.', 'SecurityError')
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the single-key switch', () => {
  it('is on until the person turns it off', () => {
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    expect(singleKeysOn('pd')).toBe(true)
  })

  it('stays off for the session when storage is blocked', () => {
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    setSingleKeys('sk', false)
    expect(singleKeysOn('sk')).toBe(false)
    setSingleKeys('sk', true)
    expect(singleKeysOn('sk')).toBe(true)
  })

  it('reads a choice kept in storage by an earlier session', () => {
    const getItem = (k: string) => (k === 'titlecrm.singleKeys.hw' ? 'off' : null)
    vi.stubGlobal('localStorage', { getItem, setItem: blocked })
    expect(singleKeysOn('hw')).toBe(false)
  })

  it('keeps one person’s choice from another', () => {
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked })
    setSingleKeys('am', false)
    expect(singleKeysOn('rk')).toBe(true)
  })
})

describe('shortcutAllowed', () => {
  const inside = (selector: string) => ({ closest: (s: string) => (s.split(',').some((p) => p.trim() === selector) ? {} : null) }) as unknown as EventTarget

  it('is false inside a listbox, a menu, a dialog or a field', () => {
    for (const s of ['[role="listbox"]', '[role="menu"]', '[role="dialog"]', 'input', 'textarea', 'select'])
      expect(shortcutAllowed(inside(s))).toBe(false)
  })
  it('is true on the page and with no target', () => {
    expect(shortcutAllowed(inside('nothing'))).toBe(true)
    expect(shortcutAllowed(null)).toBe(true)
  })
})
