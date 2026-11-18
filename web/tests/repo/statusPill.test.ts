import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const css = readFileSync(join(process.cwd(), 'src/styles/kit.css'), 'utf8')
const rules = [...css.matchAll(/(^|\n)([^{}\n][^{}]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[2]!.trim(), body: m[3]! }))
const statusRules = rules.filter((r) => /(^|,\s*)\.tf-status/.test(r.sel))

describe('status pill', () => {
  it('sets its text to the foreground token', () => {
    const pill = statusRules.find((r) => r.sel === '.tf-status')
    expect(pill?.body).toMatch(/(^|[;\s])color:\s*var\(--foreground\)/)
  })
  it('uses the company colour only as the dot and a soft fill behind the text', () => {
    const users = statusRules.filter((r) => /var\(--c[,)]/.test(r.body))
    expect(users.map((r) => r.sel).sort()).toEqual(['.tf-status', '.tf-status__dot'])
    for (const r of users) {
      for (const decl of r.body.split(';').filter((d) => /var\(--c[,)]/.test(d))) {
        expect(decl.trim()).toMatch(/^background:/)
      }
    }
    const fill = statusRules.find((r) => r.sel === '.tf-status')?.body.match(/background:\s*color-mix\(in oklab, var\(--c, var\(--primary\)\) (\d+)%, var\(--card\)\)/)
    expect(Number(fill?.[1])).toBeLessThanOrEqual(12)
  })
  it('draws a chip as the same borderless pill outside the classic report', () => {
    const badge = rules.find((r) => r.sel === '.tf-badge:not([data-look="classic"] *)')
    const pill = statusRules.find((r) => r.sel === '.tf-status')
    expect(badge?.body).toMatch(/border:\s*0/)
    for (const prop of ['min-height', 'padding', 'gap']) {
      expect(badge?.body.match(new RegExp(`${prop}:\\s*([^;]+)`))?.[1]).toBe(pill?.body.match(new RegExp(`${prop}:\\s*([^;]+)`))?.[1])
    }
  })
})
