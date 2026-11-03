import { describe, expect, it } from 'vitest'
import type { County } from '@/data/types'
import { countyKey, countyOptions } from '@/features/reference/counties/countyFacet'

const county = (n: string, st: string): County => ({ n, st, idx: null, links: {} })

describe('the county facet', () => {
  it('lists counties grouped by state, states and names in order', () => {
    const opts = countyOptions([county('Shelby', 'TN'), county('Fulton', 'GA'), county('Allegheny', 'PA'), county('Cambria', 'PA')])
    expect(opts.map((o) => `${o.group}:${o.label}`)).toEqual(['GA:Fulton', 'PA:Allegheny', 'PA:Cambria', 'TN:Shelby'])
  })

  it('keeps two counties of the same name apart by state', () => {
    expect(countyKey(county('Franklin', 'PA'))).not.toBe(countyKey(county('Franklin', 'OH')))
  })
})
