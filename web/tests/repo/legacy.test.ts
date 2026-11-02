import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const CEILING = 1315
const LEGACY = [
  'dark',
  'mono',
  'gr',
  'ok',
  'warn',
  'bad',
  'br',
  'app',
  'side',
  'logo',
  'tenant',
  'av',
  'nm',
  'cx',
  'navlbl',
  'me',
  'lo',
  'main',
  'top',
  'clock',
  'ic',
  'dot',
  'wrap',
  'pg',
  'sub',
  'hd',
  'r',
  'sec',
  'card',
  'ch',
  'cb',
  'lb',
  'kpis',
  'kpi',
  't',
  'i',
  'v',
  'd',
  'alert',
  'warnk',
  'pipe',
  'pchip',
  'on',
  'dt',
  'n',
  'tbl',
  'tsc',
  'trow',
  'h',
  'tb',
  'cell',
  's',
  'empty',
  'ei',
  'chip',
  'b',
  'pl',
  'due',
  'late',
  'asg',
  'ava',
  'none',
  'self',
  'fbar',
  'pill',
  'sp',
  'cnt',
  'frm',
  'fld',
  'hint',
  'ro',
  'bnr',
  'bi',
  'bt',
  'bs',
  'ba',
  'asm',
  'ai',
  'rows',
  'rw',
  'sd',
  'kv',
  'bar',
  'two',
  'mat',
  'skip',
  'burger',
  'who',
  'corner',
  'split',
  'step',
  'sh',
  'sn',
  'sd2',
  'now',
  'lit',
  'sel',
  'brand',
  'clk',
  'tot',
  'stepn',
  'anim',
  'navopen',
  'tl',
  'tl-e',
  'tl-when',
  'tl-body',
  'tl-who',
  'tl-what',
  'hbars',
  'hbar',
  'hbar-n',
  'hbar-t',
  'hbar-f',
  'hbar-l',
]

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx$/.test(name)) out.push(full)
  }
  return out
}

function classTokens(src: string): string[] {
  const attrs = src.match(/className=(?:"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\})/g) ?? []
  return attrs.flatMap((a) => (a.match(/"[^"]*"|'[^']*'|`[^`]*`/g) ?? []).flatMap((s) => s.slice(1, -1).split(/\s+/)))
}

const NOT_CLASSES = new Set(['none'])

const sheets = ['src/styles/design.css', 'src/styles/index.css'].map((f) => readFileSync(join(ROOT, f), 'utf8')).join('\n')

function defined(): Set<string> {
  const found = new Set<string>()
  for (const m of sheets.matchAll(/([^{}]+)\{/g)) {
    for (const c of m[1]!.matchAll(/\.([a-z][\w-]*)/g)) found.add(c[1]!)
  }
  return found
}

const files = () => ['src/features', 'src/app', 'src/shared'].flatMap((d) => walk(join(ROOT, d)))

describe('the legacy design.css classes', () => {
  it('are used in className no more than the ceiling', () => {
    const selectors = new Set(LEGACY)
    const count = [...walk(join(ROOT, 'src/features')), ...walk(join(ROOT, 'src/app'))].reduce(
      (n, f) => n + classTokens(readFileSync(f, 'utf8')).filter((t) => selectors.has(t)).length,
      0,
    )
    expect(count).toBeLessThanOrEqual(CEILING)
  })
  it('are not used in className once their rule is gone', () => {
    const live = defined()
    const gone = new Set(LEGACY.filter((c) => !live.has(c) && !NOT_CLASSES.has(c)))
    const used = files().flatMap((f) =>
      classTokens(readFileSync(f, 'utf8'))
        .filter((t) => gone.has(t))
        .map((t) => `${f.replace(ROOT, '')}: ${t}`),
    )
    expect(used).toEqual([])
  })
})
