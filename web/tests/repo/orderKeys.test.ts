import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

describe('the order page keys', () => {
  it('binds n on a server order as well as a seed one', () => {
    const src = readFileSync(join(process.cwd(), 'src/features/production/orders/detail/OrderDetailPage.tsx'), 'utf8')
    expect(src).toMatch(/srv \? \{ n: openNext \}/)
  })
})
