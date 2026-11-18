import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
const kit = read('src/styles/kit.css')
const tokens = `\n${read('src/styles/tokens.css')}`

function vars(selector: string): Record<string, string> {
  const start = tokens.indexOf(`\n${selector} {`)
  const out: Record<string, string> = {}
  for (const m of tokens.slice(start, tokens.indexOf('\n}', start)).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) out[m[1]!] = m[2]!.trim()
  return out
}
const light = vars(':root,\nbody')
const dark = { ...light, ...vars('body.dark') }

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const s = parseInt(hex.slice(i, i + 2), 16) / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

const rule = (selector: string) => {
  const at = kit.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThan(-1)
  return kit.slice(at, kit.indexOf('}', at))
}

describe('the type scale', () => {
  it('sets the page title at the page step, 24 px', () => expect(rule('.tf-page-title')).toContain('var(--text-page)'))
  it('keeps one name per step: the duplicate names are gone', () => {
    expect(light['--text-2xs']).toBeUndefined()
    expect(light['--text-2xl']).toBeUndefined()
  })
  it('heads a section in sentence case at 16 px, not as an eyebrow', () => {
    const head = rule('.tf-panel__head h2, .tf-heading')
    expect(head).toContain('var(--text-base)')
    expect(head).not.toContain('uppercase')
    expect(read('src/shared/ui/PageHead.tsx')).not.toMatch(/<h2 className="tf-eyebrow/)
    expect(read('src/shared/ui/Card.tsx')).not.toContain('tf-eyebrow')
  })
  it('tracks every uppercase label with one token', () => {
    const tracked = [...kit.matchAll(/letter-spacing:\s*([^;]+);[^}]*text-transform:\s*uppercase|text-transform:\s*uppercase[^}]*letter-spacing:\s*([^;]+);/g)].map((m) => (m[1] ?? m[2])!.trim())
    expect(tracked.length).toBeGreaterThan(0)
    expect(new Set(tracked)).toEqual(new Set(['var(--tracking-eyebrow)']))
  })
})

describe.each([
  ['light', light],
  ['dark', dark],
])('the placeholder in %s', (_t, v) => {
  it('is its own colour, readable at 4.5:1 and quieter than a value', () => {
    const p = v['--placeholder']!
    expect(p).toMatch(/^#[0-9a-f]{6}$/i)
    expect(ratio(p, v['--card']!)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(p, v['--card']!)).toBeLessThan(ratio(v['--foreground']!, v['--card']!) - 4)
  })
})

describe('the kit', () => {
  it('draws placeholders upright in their own colour', () => {
    const p = kit.match(/\n([^\n{]*::placeholder[^{]*)\{([^}]*)\}/g) ?? []
    expect(p.length).toBe(1)
    expect(p[0]).toContain('var(--placeholder)')
    expect(p[0]).not.toContain('italic')
    expect(rule('.tf-trigger__value[data-empty]')).not.toContain('italic')
  })
  it('has no coloured side stripe on a panel', () => expect(kit).not.toMatch(/border-(?:left|right|top):\s*[2-9]px solid/))
  it('animates no layout property', () => expect(kit).not.toMatch(/transition:[^;]*\bwidth\b/))
  it('writes radii as tokens in the toaster and the segmented control', () => {
    for (const s of ['.tf-toaster > li', '.tf-toast__icon', '.tf-toast__rec', '.tf-toast__action', '.tf-toast__close', ':where(.tf-segmented) .tf-tab']) expect(rule(s)).not.toMatch(/border-radius:\s*[\d.]+(?:px|rem)/)
  })
  it('spaces a field after a field grid, and a grid after a field', () => expect(kit).toMatch(/:is\(\.tf-field, \.tf-fields\) \+ :is\(\.tf-field, \.tf-fields\) \{ margin-top/))
  it('shows keyboard focus on a column resize handle', () => expect(rule('.tf-table__grip:focus-visible')).toMatch(/box-shadow|outline: 2px/))
})

describe('corner sizes', () => {
  it('resolves the radius tokens to 6, 12 and full outside the classic block', () => {
    expect(light['--radius']).toBe('0.75rem')
    expect(['--radius-xs', '--radius-sm'].map((k) => light[k])).toEqual(['6px', '6px'])
    expect(['--radius-md', '--radius-lg', '--radius-xl', '--radius-2xl'].map((k) => light[k])).toEqual(['12px', 'var(--radius)', '12px', '12px'])
    expect(light['--radius-full']).toBe('9999px')
  })

  it('keeps the old radii inside the classic block', () => {
    expect(vars('[data-look="classic"]')).toEqual({
      '--radius-xs': '4px',
      '--radius-sm': 'calc(0.75rem * 0.6)',
      '--radius-md': 'calc(0.75rem * 0.8)',
      '--radius-xl': 'calc(0.75rem * 1.4)',
      '--radius-2xl': 'calc(0.75rem * 1.8)',
    })
  })
})
