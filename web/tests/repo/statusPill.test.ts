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
  it('uses the company colour only on the glyph ring and fill', () => {
    const users = statusRules.filter((r) => /var\(--c[,)]/.test(r.body))
    expect(users.length).toBeGreaterThan(0)
    for (const r of users) {
      expect(r.sel.replace(':not([data-look="classic"] *)', '')).toBe('.tf-status__glyph')
      for (const decl of r.body.split(';').filter((d) => /var\(--c[,)]/.test(d))) {
        expect(decl.trim()).toMatch(/^(border|border-color|background):/)
      }
    }
  })
})
