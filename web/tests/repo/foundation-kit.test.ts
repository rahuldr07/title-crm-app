import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { THEMES } from '@/shared/lib/appearance'
import { rulesOf, sheet, varsOf } from './css'

const G = ':not([data-look="classic"], [data-look="classic"] *)'
const kit = sheet('kit.css')
const tokens = sheet('tokens.css')
const rules = rulesOf(kit)
const scale = varsOf(tokens, ':root')

const rule = (selector: string, at = 0) => {
  const found = rules.find((r) => r.at.length === at && r.sel === `${selector}${G}`)
  expect(found, selector).toBeDefined()
  return found?.body ?? ''
}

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

describe('the type scale', () => {
  it('never goes under 12 px', () => {
    const steps = Object.entries(scale).filter(([k]) => /^--text-/.test(k))
    for (const [k, v] of steps) expect(Number(/calc\(([\d.]+)rem/.exec(v)?.[1]), k).toBeGreaterThanOrEqual(0.75)
  })

  it('scales every step by 1.125 for large text', () => {
    expect(varsOf(tokens, ':root[data-text="large"]')).toEqual({ '--ts': '1.125' })
    for (const [k, v] of Object.entries(scale).filter(([k]) => /^--text-/.test(k))) expect(v, k).toContain('var(--ts)')
  })

  it('sets the page title at 27 px and at the page step, 22 px, on a phone', () => {
    expect(scale['--text-title']).toBe('calc(1.6875rem * var(--ts))')
    expect(scale['--text-page']).toBe('calc(1.375rem * var(--ts))')
    expect(rule('.tf-page-title')).toContain('var(--text-title)')
    expect(rule('.tf-page-title', 1)).toContain('var(--text-page)')
  })

  it('heads a section in sentence case, not as an uppercase eyebrow', () => {
    expect(rule('.tf-panel__head :is(h2, h3, h4)')).toContain('var(--text-lg)')
    expect(kit.split('\n').filter((l) => /text-transform:\s*uppercase/.test(l) && !l.startsWith('.tf-set__group:') && !l.startsWith('.tf-sidebar__group:'))).toEqual([])
    const read = (f: string) => readFileSync(join(process.cwd(), 'src/shared/ui', f), 'utf8')
    expect(read('PageHead.tsx')).not.toMatch(/<h2 className="tf-eyebrow/)
    expect(read('Card.tsx')).not.toContain('tf-eyebrow')
  })
})

describe('density', () => {
  it('changes row height and padding only, never the touch target', () => {
    const compact = varsOf(tokens, ':root[data-density="compact"]')
    expect(Object.keys(compact).every((k) => ['--ctl-h', '--row-h', '--cell-py', '--card-pad', '--gap', '--stack', '--nav-h'].includes(k))).toBe(true)
    expect(compact['--touch-target']).toBeUndefined()
  })
})

describe('the placeholder', () => {
  it.each(THEMES.map((t) => t.id))('is its own colour in %s, clearly quieter than a value', (id) => {
    const at = tokens.indexOf(`[data-theme="${id}"] {`)
    const v = Object.fromEntries([...tokens.slice(at, tokens.indexOf('\n}', at)).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
    const p = v['--placeholder']!
    expect(p).toMatch(/^#[0-9a-f]{6}$/i)
    expect(p.toLowerCase()).not.toBe(v['--ink2']!.toLowerCase())
    expect(ratio(p, v['--card']!)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(p, v['--card']!)).toBeLessThan(ratio(v['--foreground']!, v['--card']!))
  })

  it('is drawn upright in that colour on every input and an empty picker', () => {
    const placeholders = rules.filter((r) => r.sel.includes('::placeholder'))
    expect(placeholders.length).toBeGreaterThan(0)
    for (const r of placeholders) {
      expect(r.body).toContain('var(--placeholder)')
      expect(r.body).not.toContain('italic')
    }
    expect(rule('.tf-trigger__value[data-empty]')).toContain('var(--placeholder)')
  })
})

describe('the kit', () => {
  it('has no coloured side stripe on a panel', () => expect(kit).not.toMatch(/border-(?:left|right|top):\s*[2-9]px solid/))
  it('animates no layout property', () => expect(kit).not.toMatch(/transition:[^;]*\bwidth\b/))
  it('writes every radius and shadow as a token', () => {
    const literal = rules.filter((r) => /border-radius:\s*[\d.]+(?:px|rem)|box-shadow:\s*0 \d+px \d+px/.test(r.body)).map((r) => r.sel)
    expect(literal).toEqual([])
  })
  it('shows keyboard focus on a column resize handle', () => expect(rule('.tf-table__grip:focus-visible')).toMatch(/outline: \dpx solid var\(--ring\)/))
})

describe('corner sizes', () => {
  it('are six, at 6, 8, 12, 16 and 16 px and full', () => {
    expect(Object.fromEntries(Object.entries(scale).filter(([k]) => k.startsWith('--radius')))).toEqual({
      '--radius-xs': '6px',
      '--radius-ctl': '8px',
      '--radius-card': '12px',
      '--radius-sheet': '16px',
      '--radius-dialog': '16px',
      '--radius-full': '9999px',
    })
  })

  it('keep the old radii inside the classic block', () => {
    expect(varsOf(tokens, '[data-look="classic"],\nmain:has([data-look="classic"]),\n.tf-column:has([data-look="classic"])')).toMatchObject({
      '--radius-xs': '4px',
      '--radius-sm': 'calc(0.75rem * 0.6)',
      '--radius-md': 'calc(0.75rem * 0.8)',
      '--radius-xl': 'calc(0.75rem * 1.4)',
      '--radius-2xl': 'calc(0.75rem * 1.8)',
    })
  })
})
