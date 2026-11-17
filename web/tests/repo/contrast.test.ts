import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const css = `\n${readFileSync(join(process.cwd(), 'src/styles/tokens.css'), 'utf8')}`

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  const end = css.indexOf('\n}', start)
  const vars: Record<string, string> = {}
  for (const m of css.slice(start, end).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) vars[m[1]!] = m[2]!.trim()
  return vars
}

const light = block(':root,\nbody')
const dark = { ...light, ...block('body.dark') }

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

describe.each([
  ['light', light],
  ['dark', dark],
])('%s tokens', (_theme, vars) => {
  it.each([
    ['--foreground', '--background', 4.5],
    ['--foreground', '--card', 4.5],
    ['--primary-foreground', '--primary', 4.5],
    ['--secondary-foreground', '--secondary', 4.5],
    ['--destructive-strong', '--card', 4.5],
    ['--warning-strong', '--card', 4.5],
    ['--success-strong', '--card', 4.5],
    ['--info-strong', '--card', 4.5],
    ['--input', '--card', 3],
    ['--ring', '--card', 3],
    ['--sidebar-foreground', '--sidebar', 4.5],
    ['--ink-text', '--ink', 4.5],
    ['--ink-meta', '--ink', 4.5],
    ['--hero-foreground', '--hero-from', 4.5],
    ['--hero-foreground', '--hero-to', 4.5],
    ['--hero-soft', '--hero-to', 4.5],
    ['--hero-mark', '--hero-to', 3],
  ] as const)('%s on %s meets %s:1', (fg, bg, min) => {
    expect(vars[fg], fg).toMatch(/^#[0-9a-f]{6}$/i)
    expect(vars[bg], bg).toMatch(/^#[0-9a-f]{6}$/i)
    expect(ratio(vars[fg]!, vars[bg]!)).toBeGreaterThanOrEqual(min)
  })
})

describe('print', () => {
  it('sets dark text on white even from dark mode', () => {
    const index = readFileSync(join(process.cwd(), 'src/styles/index.css'), 'utf8')
    const at = index.indexOf('@media print')
    const print = index.slice(at, index.indexOf('\n  }', at))
    const vars = Object.fromEntries([...print.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
    expect(vars['--background']).toBe('#fff')
    for (const k of ['--foreground', '--card-foreground', '--popover-foreground']) {
      expect(ratio(vars[k]!, '#ffffff')).toBeGreaterThanOrEqual(4.5)
    }
  })
})
