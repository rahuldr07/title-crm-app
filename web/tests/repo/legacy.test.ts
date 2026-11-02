import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const CEILING = 1622

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx$/.test(name)) out.push(full)
  }
  return out
}

function legacySelectors(): string[] {
  const css = readFileSync(join(ROOT, 'src/styles/design.css'), 'utf8')
  const found = new Set<string>()
  for (const m of css.matchAll(/([^{}]+)\{/g)) {
    for (const c of m[1]!.matchAll(/\.([a-z][\w-]*)/g)) found.add(c[1]!)
  }
  return [...found]
}

function classTokens(src: string): string[] {
  const attrs = src.match(/className=(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})/g) ?? []
  return attrs.flatMap((a) => (a.match(/"[^"]*"|'[^']*'|`[^`]*`/g) ?? []).flatMap((s) => s.slice(1, -1).split(/\s+/)))
}

describe('the legacy design.css classes', () => {
  it('are used in className no more than the ceiling', () => {
    const selectors = new Set(legacySelectors())
    const files = [...walk(join(ROOT, 'src/features')), ...walk(join(ROOT, 'src/app'))]
    const count = files.reduce((n, f) => n + classTokens(readFileSync(f, 'utf8')).filter((t) => selectors.has(t)).length, 0)
    expect(count).toBeLessThanOrEqual(CEILING)
  })
})
