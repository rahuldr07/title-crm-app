import { describe, expect, it } from 'vitest'
import { safeNext } from '@/shared/lib/nextPath'

describe('safeNext', () => {
  it('keeps a same-site path with its query', () => {
    expect(safeNext('/orders/4?tab=Docs')).toBe('/orders/4?tab=Docs')
  })
  it('rejects anything that could leave the site', () => {
    for (const bad of ['//evil.test', '/\\evil.test', '\\evil', 'https://evil.test', 'orders', '/a\nb', '', 5, undefined, null]) {
      expect(safeNext(bad), String(bad)).toBeNull()
    }
  })
})
