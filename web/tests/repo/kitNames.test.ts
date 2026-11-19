import { describe, expect, it } from 'vitest'
import { rulesOf, sheet } from './css'

const G = ':not([data-look="classic"], [data-look="classic"] *)'

describe('kit class names', () => {
  it('starts each block class once, so a new piece cannot restyle an old one by sharing its name', () => {
    const starts = rulesOf(sheet('kit.css'))
      .filter((r) => r.at.length === 0 && r.sel.endsWith(G))
      .map((r) => r.sel.slice(0, -G.length))
      .filter((s) => /^\.tf-[\w-]+$/.test(s))
    expect(starts.length).toBeGreaterThan(50)
    expect(starts.filter((name, i) => starts.indexOf(name) !== i)).toEqual([])
  })
})
