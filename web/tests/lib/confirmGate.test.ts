import { describe, expect, it } from 'vitest'
import { canConfirm } from '@/shared/lib/confirmGate'

describe('canConfirm', () => {
  const reason = { label: 'Why', placeholder: 'Say why' }
  it('needs three characters of reason', () => {
    expect(canConfirm({ reason }, 'ab')).toBe(false)
    expect(canConfirm({ reason }, 'abc')).toBe(true)
  })
  it('ignores padding around the reason', () => {
    expect(canConfirm({ reason }, '  a  ')).toBe(false)
  })
  it('needs the typed text to equal typeToConfirm', () => {
    const spec = { typeToConfirm: '4192254-2' }
    expect(canConfirm(spec, ' 4192254-2 ')).toBe(true)
    expect(canConfirm(spec, '4192254')).toBe(false)
  })
  it('trims the target as well', () => {
    expect(canConfirm({ typeToConfirm: ' Uma Sankar ' }, 'Uma Sankar')).toBe(true)
  })
  it('is always true with neither', () => {
    expect(canConfirm({}, '')).toBe(true)
  })
})
