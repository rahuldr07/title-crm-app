import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Appearance } from '@/shared/lib/appearance'

const saved = new Map<string, string>()
const html = { dataset: {} as Record<string, string> }

async function load(device?: string, dark = false) {
  saved.clear()
  html.dataset = {}
  if (device !== undefined) saved.set('titlecrm.theme', device)
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) })
  vi.stubGlobal('document', { documentElement: html })
  vi.stubGlobal('matchMedia', () => ({ matches: dark, addEventListener: () => undefined }))
  vi.resetModules()
  return import('@/shared/lib/appearance')
}

afterEach(() => vi.unstubAllGlobals())

const DEFAULT: Appearance = { ui: 'reference', mode: 'system', day: 'day', night: 'night', text: 'normal', density: 'compact' }

describe('reading a stored appearance', () => {
  it('starts on the reference layout, Match system, Day and Night, normal text and compact rows', async () => {
    expect((await load()).currentAppearance()).toEqual(DEFAULT)
  })

  it('reads the old dark and light words as a mode', async () => {
    expect((await load('dark')).currentAppearance()).toEqual({ ...DEFAULT, mode: 'night' })
    expect((await load('light')).currentAppearance()).toEqual({ ...DEFAULT, mode: 'day' })
  })

  it('falls back field by field, keeping each theme on its own side', async () => {
    const a = await load(JSON.stringify({ ui: 'odd', mode: 'night', day: 'mocha', night: 'lamplight', text: 'huge', density: 'comfortable' }))
    expect(a.currentAppearance()).toEqual({ ui: 'reference', mode: 'night', day: 'day', night: 'lamplight', text: 'normal', density: 'comfortable' })
    expect((await load('{not json')).currentAppearance()).toEqual(DEFAULT)
  })
})

describe('applying an appearance', () => {
  it('sets the theme, text size and density on the page, and keeps the choice for the person and the device', async () => {
    const a = await load()
    a.setAppearanceOwner('pd')
    a.setAppearance({ mode: 'night', night: 'mocha', text: 'large', density: 'compact' })
    expect(html.dataset).toEqual({ theme: 'mocha', ui: 'reference', text: 'large', density: 'compact' })
    expect(JSON.parse(saved.get('titlecrm.theme.pd') ?? '')).toMatchObject({ mode: 'night', night: 'mocha' })
    expect(saved.get('titlecrm.theme')).toBe(saved.get('titlecrm.theme.pd'))
    a.setAppearance({ ui: 'main', text: 'normal', density: 'comfortable' })
    expect(html.dataset).toEqual({ theme: 'mocha', ui: 'main' })
    expect(JSON.parse(saved.get('titlecrm.theme.pd') ?? '')).toMatchObject({ ui: 'main' })
  })

  it('follows the device between the day and night themes on Match system', async () => {
    const a = await load(JSON.stringify({ mode: 'system', day: 'paper', night: 'contrast-night' }), true)
    a.setAppearance({})
    expect(html.dataset.theme).toBe('contrast-night')
  })

  it('swaps in the person’s own choice on sign-in, and the device copy follows it', async () => {
    const a = await load(JSON.stringify({ mode: 'day', day: 'paper' }))
    saved.set('titlecrm.theme.us', JSON.stringify({ mode: 'night', night: 'lamplight' }))
    a.setAppearanceOwner('us')
    expect(a.currentAppearance()).toMatchObject({ mode: 'night', night: 'lamplight' })
    expect(JSON.parse(saved.get('titlecrm.theme') ?? '')).toMatchObject({ mode: 'night', night: 'lamplight' })
  })

  it('picks a theme on its own side, keeping Match system', async () => {
    const { pickTheme } = await load()
    expect(pickTheme(DEFAULT, 'mocha')).toMatchObject({ mode: 'system', night: 'mocha', day: 'day' })
    expect(pickTheme({ ...DEFAULT, mode: 'night' }, 'paper')).toMatchObject({ mode: 'day', day: 'paper' })
  })
})
