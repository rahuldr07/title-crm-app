import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'

const LOGGER = 'src/shared/lib/log.ts'

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const rel = `${dir}/${name}`
    if (statSync(rel).isDirectory()) walk(rel, out)
    else out.push(rel)
  }
  return out
}

describe('console', () => {
  it('is called only by the logger, so every entry is redacted and carries its context', () => {
    const calling = walk('src')
      .filter((p) => /\.(tsx?|mjs|js)$/.test(p) && p !== LOGGER)
      .filter((p) => /\bconsole\s*\./.test(readFileSync(p, 'utf8')))
    expect(calling).toEqual([])
  })
})
