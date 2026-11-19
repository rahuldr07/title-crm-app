import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const SRC = join(process.cwd(), 'src')

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

function calls(source: string): { first: string; all: string }[] {
  const found: { first: string; all: string }[] = []
  for (const m of source.matchAll(/(?<![\w.])toast\(/g)) {
    let depth = 1
    let quote = ''
    let firstEnd = -1
    let i = m.index + m[0].length
    for (; i < source.length && depth > 0; i++) {
      const c = source[i]!
      if (quote) {
        if (c === '\\') i++
        else if (c === quote) quote = ''
      } else if (c === "'" || c === '"' || c === '`') quote = c
      else if ('([{'.includes(c)) depth++
      else if (')]}'.includes(c)) depth--
      else if (c === ',' && depth === 1 && firstEnd < 0) firstEnd = i
    }
    const start = m.index + m[0].length
    found.push({ first: source.slice(start, firstEnd < 0 ? i - 1 : firstEnd), all: source.slice(start, i - 1) })
  }
  return found
}

const files = walk(SRC).map((path) => ({ path: path.slice(SRC.length + 1), source: readFileSync(path, 'utf8') }))

describe('toast rules', () => {
  it('never toasts a refusal', () => {
    const said = (first: string) => /^\s*\{/.test(first) ? (/\btitle:\s*([^,]+)/.exec(first)?.[1] ?? '') : first
    const bad = files.flatMap((f) => calls(f.source).filter((c) => /refus(?!e\()/i.test(said(c.first))).map((c) => `${f.path}: toast(${c.first})`))
    expect(bad).toEqual([])
  })
  it('keeps money out of toasts in files with no pricing check (check:pricing is the real net)', () => {
    const guard = /can\('pricing'\)|has\('pricing'\)|\.includes\('pricing'\)|canSeePricing|cap="pricing"/
    const money = /\$(?![{a-zA-Z_])|₹|\b(?:money|usd|rupees)\(/
    const bad = files
      .filter((f) => !guard.test(f.source))
      .flatMap((f) => calls(f.source).filter((c) => money.test(c.all)).map((c) => `${f.path}: toast(${c.all})`))
    expect(bad).toEqual([])
  })
})
