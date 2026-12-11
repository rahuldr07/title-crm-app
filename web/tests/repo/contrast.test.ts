import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEMES } from '@/shared/lib/appearance'

const read = (f: string) => readFileSync(join(process.cwd(), 'src/styles', f), 'utf8')
const tokens = `\n${read('tokens.css')}`

const varsIn = (text: string): Record<string, string> =>
  Object.fromEntries([...text.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))

function theme(id: string): Record<string, string> {
  const start = tokens.indexOf(`[data-theme="${id}"] {`)
  expect(start, id).toBeGreaterThan(-1)
  return varsIn(tokens.slice(start, tokens.indexOf('\n}', start)))
}

function channel(v: number): number {
  const s = v / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance(hex: string): number {
  const h = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((i) => channel(parseInt(h.slice(i, i + 2), 16))) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function ratio(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)]
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}

const SURFACES = ['--background', '--card', '--surface2']
const STATES = ['danger', 'warning', 'success', 'info']
const HUES = ['blue', 'violet', 'teal', 'pink', 'amber', 'green']

const PAIRS: readonly (readonly [string, string, number])[] = [
  ...SURFACES.flatMap((s) => [
    ['--foreground', s, 4.5],
    ['--ink2', s, 4.5],
    ['--accent-text', s, 4.5],
    ['--control', s, 3],
    ['--ring', s, 3],
    ['--primary', s, 3],
  ] as const),
  ['--foreground', '--surface3', 4.5],
  ['--ink2', '--surface3', 4.5],
  ['--primary-foreground', '--primary', 4.5],
  ['--foreground', '--accent-soft', 4.5],
  ['--ink2', '--accent-soft', 4.5],
  ['--primary', '--accent-soft', 3],
  ['--card', '--danger-text', 4.5],
  ['--card', '--foreground', 4.5],
  ['--card', '--inverse', 4.5],
  ['--heading', '--card', 4.5],
  ['--heading', '--background', 4.5],
  ['--placeholder', '--card', 4.5],
  ['--ink2', '--warning-soft', 4.5],
  ...STATES.flatMap((k) => [
    [`--${k}-text`, `--${k}-soft`, 4.5],
    [`--${k}-solid`, `--${k}-soft`, 3],
    [`--${k}-solid`, '--card', 3],
    [`--${k}-solid`, '--surface2', 3],
    [`--${k}-text`, '--card', 4.5],
    [`--${k}-text`, '--surface2', 4.5],
  ] as const),
  ...HUES.flatMap((h) => [
    [`--hue-${h}-text`, `--hue-${h}-soft`, 4.5],
    [`--hue-${h}-solid`, `--hue-${h}-soft`, 3],
    [`--hue-${h}-solid`, '--card', 3],
    [`--hue-${h}-solid`, '--surface2', 3],
  ] as const),
]

describe('every theme', () => {
  it.each(THEMES.map((t) => t.id))('%s holds every pair it uses to AA', (id) => {
    const vars = theme(id)
    const failing = PAIRS.filter(([fg, bg, min]) => !/^#[0-9a-f]{6}$/i.test(vars[fg] ?? '') || !/^#[0-9a-f]{6}$/i.test(vars[bg] ?? '') || ratio(vars[fg]!, vars[bg]!) < min)
    expect(failing.map(([fg, bg, min]) => `${fg} on ${bg} under ${min}:1`)).toEqual([])
  })

  it('define every colour the Day theme defines', () => {
    const day = Object.keys(theme('day'))
    for (const t of THEMES) expect(Object.keys(theme(t.id)), t.id).toEqual(expect.arrayContaining(day))
  })
})

describe('print', () => {
  it('pins dark text on white under any theme', () => {
    const index = read('index.css')
    const at = index.indexOf('@media print')
    const vars = varsIn(index.slice(at, index.indexOf('\n  }', at)))
    expect(vars['--background']).toBe('#fff')
    expect(vars['--card']).toBe('#fff')
    for (const k of ['--foreground', '--ink2']) expect(ratio(vars[k]!, '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
})
