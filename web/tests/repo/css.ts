import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Rule {
  sel: string
  body: string
  at: string[]
}

export const sheet = (f: string): string => readFileSync(join(process.cwd(), 'src/styles', f), 'utf8')

const NESTS = /^@(media|supports|layer|container|scope)\b/

function close(css: string, from: number): number {
  let depth = 0
  let quote = ''
  for (let i = from; i < css.length; i++) {
    const c = css[i]!
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return i
  }
  throw new Error(`Unclosed block at ${from}: ${css.slice(from - 60, from)}`)
}

export function rulesOf(css: string, at: string[] = []): Rule[] {
  const out: Rule[] = []
  let start = 0
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (c === ';' || c === '}') start = i + 1
    else if (c === '"' || c === "'") i = css.indexOf(c, i + 1)
    else if (c === '{') {
      const prelude = css.slice(start, i).trim()
      const end = close(css, i)
      const inner = css.slice(i + 1, end)
      if (NESTS.test(prelude)) out.push(...rulesOf(inner, [...at, prelude]))
      else if (!prelude.startsWith('@')) out.push({ sel: prelude, body: inner.trim(), at })
      i = end
      start = end + 1
    }
  }
  return out
}

export function partsOf(selector: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (const [i, c] of [...selector].entries()) {
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (c === ',' && depth === 0) {
      parts.push(selector.slice(from, i).trim())
      from = i + 1
    }
  }
  return [...parts, selector.slice(from).trim()]
}

export function varsOf(css: string, selector: string): Record<string, string> {
  const rule = rulesOf(css).find((r) => r.at.length === 0 && r.sel === selector)
  if (!rule) throw new Error(`No rule ${selector}`)
  return Object.fromEntries([...rule.body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]))
}
