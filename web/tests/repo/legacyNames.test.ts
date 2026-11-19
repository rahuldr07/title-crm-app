import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { rulesOf, sheet } from './css'

const ROOT = process.cwd()
const tokens = rulesOf(sheet('tokens.css'))
const isClassic = (sel: string) => sel.includes('[data-look="classic"]')
const names = (body: string) => [...body.matchAll(/(--[a-z][\w-]*)\s*:/g)].map((m) => m[1]!)

const current = new Set(tokens.filter((r) => !isClassic(r.sel)).flatMap((r) => names(r.body)))
const LEGACY = new Set(tokens.filter((r) => isClassic(r.sel)).flatMap((r) => names(r.body)).filter((n) => !current.has(n)))

const KEPT = [/^ {2}--font-weight-bold: var\(--weight-bold\);$/, /^ {2}--color-success-strong: var\(--success-strong\);$/, /look === 'classic' \?/, /^\[data-look="classic"\] \.tf-menu__item \{/]

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.(tsx?|css)$/.test(name)) out.push(full.slice(ROOT.length + 1))
  }
  return out
}

const outside = (f: string) =>
  !f.startsWith('src/features/production/commitment/') && f !== 'src/styles/classic.css' && f !== 'src/styles/tokens.css'

function offences(f: string, text: string): string[] {
  return text
    .split('\n')
    .flatMap((line, i) =>
      KEPT.some((k) => k.test(line))
        ? []
        : [...line.matchAll(/(?:var|-|\b[a-z]+:?)?\((--[a-z][\w-]*)/g)].map((m) => m[1]!).filter((n) => LEGACY.has(n)).map((n) => `${f}:${i + 1} ${n}`),
    )
}

describe('the old token names', () => {
  it('are known, from the classic blocks', () => {
    for (const n of ['--muted', '--input', '--destructive-strong', '--radius-md', '--shadow-sm']) expect(LEGACY.has(n), n).toBe(true)
  })

  it('appear nowhere outside the Commitment report, its kit, its two blocks, its menu item, the two @theme lines and the tooltip’s classic branch', () => {
    const found = walk(join(ROOT, 'src'))
      .filter(outside)
      .flatMap((f) => offences(f, readFileSync(join(ROOT, f), 'utf8')))
    const inTokens = tokens.filter((r) => !isClassic(r.sel)).flatMap((r) => offences(`tokens.css ${r.sel}`, r.body))
    expect([...found, ...inTokens]).toEqual([])
  })
})
