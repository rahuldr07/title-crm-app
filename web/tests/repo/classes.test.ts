import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const SHEETS = ['tokens.css', 'kit.css', 'index.css'].map((f) => readFileSync(join(ROOT, 'src/styles', f), 'utf8')).join('\n')
const OLD = new Set(['gr', 'ok', 'warn', 'bad', 'br', 'mono', 'sec', 'card', 'ch', 'cb', 'lb', 'kpis', 'kpi', 'cell', 'chip', 'pill', 'rows', 'rw', 'sd', 'mat', 'two', 'anim', 'lit', 'now', 'done', 'v', 's', 'n', 'bdg', 'tbl', 'trow', 'fbar', 'bnr', 'asm'])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

const files = walk(join(ROOT, 'src')).map((f) => ({ f: f.slice(ROOT.length + 1), src: readFileSync(f, 'utf8') }))

function classTokens(src: string): string[] {
  const attrs = src.match(/className=(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})/g) ?? []
  return attrs
    .map((a) => a.replace(/[!=]==\s*(["'`])[^"'`]*\1/g, ''))
    .flatMap((a) => (a.match(/"[^"]*"|'[^']*'|`[^`]*`/g) ?? []).flatMap((s) => s.slice(1, -1).split(/[\s'"]+/)))
}

const ours = (t: string) => /^(tf|is|si|so)-[a-z]/.test(t) || OLD.has(t)

describe('the stylesheets', () => {
  it('have a rule for every kit, sign-in or state class a className names', () => {
    const defined = new Set([...SHEETS.matchAll(/([^{}]+)\{/g)].flatMap((m) => [...m[1]!.matchAll(/\.([a-zA-Z][\w-]*)/g)].map((c) => c[1]!)))
    const missing = files.flatMap(({ f, src }) =>
      classTokens(src)
        .filter((t) => ours(t) && !t.includes('$') && !defined.has(t))
        .map((t) => `${f}: ${t}`),
    )
    expect(missing).toEqual([])
  })

  it('define every custom property a var() names', () => {
    const set = new Set(
      [SHEETS, ...files.map((x) => x.src)].flatMap((s) => [...s.matchAll(/['"]?(--[a-z][\w-]*)['"]?\s*:/g)].map((m) => m[1]!)),
    )
    const tailwind = (v: string) => /^--(tw-|radix-|color-|spacing$|default-|font-weight-)/.test(v)
    const missing = [{ f: 'src/styles', src: SHEETS }, ...files].flatMap(({ f, src }) =>
      [...src.matchAll(/var\((--[a-z][\w-]*)/g)]
        .map((m) => m[1]!)
        .filter((v) => !v.endsWith('-') && !set.has(v) && !tailwind(v))
        .map((v) => `${f}: ${v}`),
    )
    expect([...new Set(missing)]).toEqual([])
  })
})
