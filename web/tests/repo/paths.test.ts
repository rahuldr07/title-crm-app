import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = process.cwd()
const TREES = ['src', 'server', 'tests']

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`
    out.push(rel)
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out)
  }
  return out
}

const moduleKey = (p: string) => p.toLowerCase().replace(/\.(tsx?|mjs|js)$/, '')

function caseClashes(paths: readonly string[]): string[][] {
  const byKey = new Map<string, string[]>()
  for (const p of paths) byKey.set(moduleKey(p), [...(byKey.get(moduleKey(p)) ?? []), p])
  return [...byKey.values()].filter((group) => group.length > 1)
}

describe('paths', () => {
  it('finds two names an import cannot tell apart on a case-insensitive disk', () => {
    expect(caseClashes(['src/a/LeavePolicy.tsx', 'src/a/leavePolicy.ts', 'src/a/other.ts'])).toEqual([
      ['src/a/LeavePolicy.tsx', 'src/a/leavePolicy.ts'],
    ])
    expect(caseClashes(['src/Reports', 'src/reports'])).toEqual([['src/Reports', 'src/reports']])
    expect(caseClashes(['src/a/leave.ts', 'src/a/leave.test.ts', 'src/a/Leaves.tsx'])).toEqual([])
  })

  it('never differ only by case or extension, so `./x` resolves to one file on every disk', () => {
    const paths = TREES.flatMap((t) => walk(t))
    expect(paths.length).toBeGreaterThan(300)
    expect(caseClashes(paths)).toEqual([])
  })

  it('keeps tests only in tests/repo, tests/domain and tests/lib', () => {
    const stray = [...walk('src'), ...walk('server'), ...walk('api'), ...walk('tests')].filter(
      (p) => p.endsWith('.test.ts') && !/^tests\/(repo|domain|lib)\//.test(p),
    )
    expect(stray).toEqual([])
  })

  it('keeps screens on the wrappers: only the app shell imports a primitive', () => {
    const reaching = [...walk('src/features'), ...walk('src/app')]
      .filter((p) => /\.tsx?$/.test(p) && p !== 'src/app/AppShell.tsx')
      .filter((p) => /['"`]@\/shared\/ui\/primitives\//.test(readFileSync(join(ROOT, p), 'utf8')))
    expect(reaching).toEqual([])
  })
})
