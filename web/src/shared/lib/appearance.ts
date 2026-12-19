import { createStore, useStoreSlice } from '@/shared/lib/store'

export type ThemeId = 'day' | 'sky' | 'slate' | 'lavender' | 'mint' | 'paper' | 'contrast' | 'night' | 'mocha' | 'lamplight' | 'contrast-night'

export const THEMES: readonly { id: ThemeId; name: string; mode: 'day' | 'night'; why: string }[] = [
  { id: 'day', name: 'Warm stone', mode: 'day', why: 'The default' },
  { id: 'sky', name: 'Blue-grey', mode: 'day', why: 'Cool and airy' },
  { id: 'slate', name: 'Cool grey', mode: 'day', why: 'The page stands out most' },
  { id: 'lavender', name: 'Lavender', mode: 'day', why: 'A soft violet tint' },
  { id: 'mint', name: 'Mint', mode: 'day', why: 'A calm green tint' },
  { id: 'paper', name: 'Paper', mode: 'day', why: 'Long reading, low glare' },
  { id: 'contrast', name: 'High contrast', mode: 'day', why: 'Maximum legibility' },
  { id: 'night', name: 'Night', mode: 'night', why: 'For the dark hours' },
  { id: 'mocha', name: 'Catppuccin Mocha', mode: 'night', why: 'The palette many already love' },
  { id: 'lamplight', name: 'Lamplight', mode: 'night', why: 'Dim and warm, for tired eyes' },
  { id: 'contrast-night', name: 'High contrast night', mode: 'night', why: 'Maximum legibility in the dark' },
]

export type UiVariant = 'main' | 'reference'

export interface Appearance {
  ui: UiVariant
  mode: 'system' | 'day' | 'night'
  day: ThemeId
  night: ThemeId
  text: 'normal' | 'large'
  density: 'comfortable' | 'compact'
}

const LAST = 'titlecrm.theme'

const themeOf = (id: unknown, mode: 'day' | 'night') => THEMES.find((t) => t.id === id && t.mode === mode)?.id ?? mode

function parsed(raw: string | null): Record<string, unknown> {
  try {
    const read: unknown = JSON.parse(raw ?? 'null')
    return typeof read === 'object' && read !== null ? (read as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function readAppearance(raw: string | null): Appearance {
  const read = raw === 'dark' ? { mode: 'night' } : raw === 'light' ? { mode: 'day' } : parsed(raw)
  return {
    ui: read.ui === 'main' ? 'main' : 'reference',
    mode: read.mode === 'day' || read.mode === 'night' ? read.mode : 'system',
    day: themeOf(read.day, 'day'),
    night: themeOf(read.night, 'night'),
    text: read.text === 'large' ? 'large' : 'normal',
    density: read.density === 'comfortable' ? 'comfortable' : 'compact',
  }
}

const resolveTheme = (a: Appearance, systemDark: boolean): ThemeId =>
  (a.mode === 'system' ? systemDark : a.mode === 'night') ? a.night : a.day

export function pickTheme(a: Appearance, id: ThemeId): Appearance {
  const side = THEMES.find((t) => t.id === id)?.mode ?? 'day'
  return { ...a, [side]: id, mode: a.mode === 'system' ? 'system' : side }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function keep(key: string, raw: string): void {
  try {
    localStorage.setItem(key, raw)
  } catch {
    return
  }
}

function lookSheet(on: boolean): void {
  if (typeof document.getElementById !== 'function') return
  const had = document.getElementById('ui-reference')
  if (!on) had?.remove()
  if (!on || had) return
  const link = document.createElement('link')
  link.rel = 'stylesheet'
  link.id = 'ui-reference'
  link.href = '/reference.css'
  document.head.append(link)
}

const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)')

const store = createStore<{ owner: string | null; value: Appearance; dark: boolean }>({
  owner: null,
  value: readAppearance(stored(LAST)),
  dark: media?.matches ?? false,
})

store.subscribe(() => {
  const { value, dark } = store.get()
  try {
    const { dataset } = document.documentElement
    dataset.theme = resolveTheme(value, dark)
    dataset.ui = value.ui
    if (value.text === 'large') dataset.text = 'large'
    else delete dataset.text
    if (value.density === 'compact') dataset.density = 'compact'
    else delete dataset.density
    lookSheet(value.ui === 'reference')
  } catch {
    return
  }
})

media?.addEventListener('change', (e) => store.update((s) => ({ ...s, dark: e.matches })))

export const currentAppearance = (): Appearance => store.get().value

export const useAppearance = (): Appearance => useStoreSlice(store, (s) => s.value)

export const useVariant = (): UiVariant => useStoreSlice(store, (s) => s.value.ui)

export const useThemeId = (): ThemeId => useStoreSlice(store, (s) => resolveTheme(s.value, s.dark))

export function setAppearance(patch: Partial<Appearance>): void {
  const { owner, value } = store.get()
  const next = { ...value, ...patch }
  const raw = JSON.stringify(next)
  if (owner) keep(`${LAST}.${owner}`, raw)
  keep(LAST, raw)
  store.update((s) => ({ ...s, value: next }))
}

export function setAppearanceOwner(personId: string | null): void {
  const value = readAppearance(stored(personId ? `${LAST}.${personId}` : LAST))
  keep(LAST, JSON.stringify(value))
  store.update((s) => ({ ...s, owner: personId, value }))
}
