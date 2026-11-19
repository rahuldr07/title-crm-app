import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const sheet = (f: string) => readFileSync(join(ROOT, 'src', f), 'utf8')
const OURS = ['styles/tokens.css', 'styles/kit.css', 'styles/index.css', 'app/sheet/gallery.css'].map(sheet).join('\n')
const SHEETS = `${OURS}\n${sheet('styles/classic.css')}`
const OLD = new Set([
  'dark', 'mono', 'gr', 'ok', 'warn', 'bad', 'br', 'app', 'side', 'logo', 'tenant', 'av', 'nm', 'cx', 'navlbl', 'me', 'lo', 'main', 'top', 'clock',
  'ic', 'dot', 'wrap', 'pg', 'sub', 'hd', 'r', 'sec', 'card', 'ch', 'cb', 'lb', 'kpis', 'kpi', 't', 'i', 'v', 'd', 'alert', 'warnk', 'pipe', 'pchip',
  'on', 'dt', 'n', 'tbl', 'tsc', 'trow', 'h', 'tb', 'cell', 's', 'empty', 'ei', 'chip', 'b', 'pl', 'due', 'late', 'asg', 'ava', 'none', 'self',
  'fbar', 'pill', 'sp', 'cnt', 'frm', 'fld', 'hint', 'ro', 'bnr', 'bi', 'bt', 'bs', 'ba', 'asm', 'ai', 'rows', 'rw', 'sd', 'kv', 'bar', 'two', 'mat',
  'skip', 'burger', 'who', 'corner', 'split', 'step', 'sh', 'sn', 'sd2', 'now', 'lit', 'sel', 'brand', 'clk', 'tot', 'stepn', 'anim', 'navopen',
  'tl', 'tl-e', 'tl-when', 'tl-body', 'tl-who', 'tl-what', 'hbars', 'hbar', 'hbar-n', 'hbar-t', 'hbar-f', 'hbar-l'
])

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

const files = walk(join(ROOT, 'src')).map((f) => ({ f: f.slice(ROOT.length + 1), src: readFileSync(f, 'utf8') }))

function braced(src: string, from: number): string {
  let depth = 0
  for (let i = from; i < src.length; i++) {
    if (src[i] === '{') depth++
    else if (src[i] === '}' && --depth === 0) return src.slice(from, i + 1)
  }
  return src.slice(from)
}

function classTokens(src: string): string[] {
  const attrs = [...src.matchAll(/\b(?:className|[a-z]\w*Class)=(?:"[^"]*"|'[^']*'|\{)/g)].map((m) => (m[0].endsWith('{') ? braced(src, m.index + m[0].length - 1) : m[0]))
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
      [SHEETS, ...files.map((x) => x.src)].flatMap((s) => [...s.matchAll(/['"]?(--[a-z][\w-]*)['"]?\s*:|setProperty\(['"](--[a-z][\w-]*)/g)].map((m) => (m[1] ?? m[2])!)),
    )
    const tailwind = (v: string) => /^--(tw-|radix-|spacing$|default-|font-weight-)/.test(v)
    const missing = [{ f: 'src/styles', src: OURS }, ...files].flatMap(({ f, src }) =>
      [...src.matchAll(/(?:var|-)\((?:[a-z-]+:)?(--[a-z][\w-]*)/g)]
        .map((m) => m[1]!)
        .filter((v) => !v.endsWith('-') && !set.has(v) && !tailwind(v))
        .map((v) => `${f}: ${v}`),
    )
    expect([...new Set(missing)]).toEqual([])
  })
})
