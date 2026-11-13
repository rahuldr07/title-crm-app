import { describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { AREAS, LEGACY, PERMISSIONS } from '@/domain/auth/registry'

const ROOT = process.cwd()
const KNOWN = new Set([...Object.keys(PERMISSIONS), ...Object.keys(LEGACY)])
const HELD = /\.includes\('([a-z_]+(?:\.[a-z_]+)+)'\)/g
const QUOTED = /'([a-z_]+(?:\.[a-z_]+)+)'/g
const WHOLE_FILES = ['src/domain/auth/serverCaps.ts', 'src/domain/auth/capWords.ts']

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) sources(full, out)
    else if (/\.tsx?$/.test(name)) out.push(full)
  }
  return out
}

const named = (pattern: RegExp, text: string) => [...text.matchAll(pattern)].map((m) => m[1] ?? '')

const unknownIn = (keys: readonly string[]): string[] => [...new Set(keys.filter((k) => !KNOWN.has(k)))]

describe('the permission registry', () => {
  it('is generated from the contract and up to date', () => {
    expect(() => execFileSync('node', ['scripts/registry.mjs', '--check'], { cwd: ROOT, stdio: 'pipe' })).not.toThrow()
  })

  it('holds the catalogue the backend publishes', () => {
    expect(Object.keys(PERMISSIONS)).toHaveLength(73)
    for (const p of Object.values(PERMISSIONS)) expect(Object.keys(AREAS)).toContain(p.area)
    expect(LEGACY['orders.view.all']).toEqual([['orders.view', 'company']])
  })

  it('knows every server permission the screens test for', () => {
    const held = sources(join(ROOT, 'src')).flatMap((f) => named(HELD, readFileSync(f, 'utf8')))
    const tables = WHOLE_FILES.flatMap((f) => named(QUOTED, readFileSync(join(ROOT, f), 'utf8')))
    expect(held.length).toBeGreaterThan(50)
    expect(tables.length).toBeGreaterThan(50)
    expect(unknownIn([...held, ...tables])).toEqual([])
  })

  it('catches a misspelt or invented permission', () => {
    expect(unknownIn(['orders.veiw', 'orders.view', 'orders.fees', 'pricing.view'])).toEqual(['orders.veiw', 'pricing.view'])
  })
})
