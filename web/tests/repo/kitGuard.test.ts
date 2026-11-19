import { describe, expect, it } from 'vitest'
import { partsOf, rulesOf, sheet } from './css'

const G = ':not([data-look="classic"], [data-look="classic"] *)'
const C = ':is([data-look="classic"], [data-look="classic"] *)'
const OUTSIDE = new Set([':root', '.is-lit', '[data-look="classic"] .tf-menu__item'])

const kit = sheet('kit.css')
const classic = sheet('classic.css')

function subject(part: string): string {
  let depth = 0
  let from = 0
  for (const [i, c] of [...part].entries()) {
    if (c === '(' || c === '[') depth++
    else if (c === ')' || c === ']') depth--
    else if (depth === 0 && /[\s>+~]/.test(c)) from = i + 1
  }
  return part.slice(from).replace(/::[\w-]+(\([^)]*\))?$/, '')
}

describe('the kit guard', () => {
  it('holds every part of every kit selector to G on its subject, so no kit rule reaches the Commitment report', () => {
    const unguarded = rulesOf(kit)
      .flatMap((r) => partsOf(r.sel))
      .filter((p) => !OUTSIDE.has(p) && !subject(p).includes(G))
    expect(unguarded).toEqual([])
  })

  it('scopes every rule of the frozen classic kit to the report', () => {
    const loose = rulesOf(classic)
      .flatMap((r) => partsOf(r.sel))
      .filter((p) => !p.includes(C))
    expect(loose).toEqual([])
  })

  it('leaves the guard out of every at-rule, where it would break the rule', () => {
    const preludes = [...`${kit}\n${classic}`.matchAll(/@[a-z-]+[^{;]*/g)].map((m) => m[0])
    expect(preludes.filter((p) => p.includes('data-look') && !p.startsWith('@scope'))).toEqual([])
    expect(preludes.filter((p) => /^@media/.test(p) && !/^@media\s+(?:not\s+|only\s+)?(?:print|screen|\()/.test(p))).toEqual([])
  })
})
