import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const kit = readFileSync(join(process.cwd(), 'src/styles/kit.css'), 'utf8')

describe('kit class names', () => {
  it('starts each block class once, so a new piece cannot restyle an old one by sharing its name', () => {
    const starts = [...kit.matchAll(/^(\.tf-[\w-]+) \{/gm)].map((m) => m[1])
    expect(starts.filter((name, i) => starts.indexOf(name) !== i)).toEqual([])
  })
})
