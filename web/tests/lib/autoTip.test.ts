import { describe, expect, it } from 'vitest'
import { tipPlace, tipText } from '@/shared/lib/autoTip'

const VIEW = { width: 1000, height: 800 }
const TIP = { width: 100, height: 30 }

describe('placing a tooltip', () => {
  it('sits centred above what it names', () => {
    expect(tipPlace({ left: 400, top: 300, width: 40, height: 40 }, TIP, VIEW)).toEqual({ left: 370, top: 264 })
  })

  it('goes below when there is no room above', () => {
    expect(tipPlace({ left: 400, top: 10, width: 40, height: 40 }, TIP, VIEW).top).toBe(56)
  })

  it('never leaves the window sideways', () => {
    expect(tipPlace({ left: 0, top: 300, width: 40, height: 40 }, TIP, VIEW).left).toBe(8)
    expect(tipPlace({ left: 980, top: 300, width: 20, height: 40 }, TIP, VIEW).left).toBe(892)
  })
})

describe('a tooltip beside a sidebar item', () => {
  it('sits to the right, level with it', () => {
    expect(tipPlace({ left: 16, top: 300, width: 40, height: 40 }, TIP, VIEW, true)).toEqual({ left: 62, top: 305 })
  })

  it('goes above when there is no room beside', () => {
    expect(tipPlace({ left: 900, top: 300, width: 40, height: 40 }, TIP, VIEW, true).top).toBe(264)
  })
})

describe('a tooltip’s words', () => {
  it('are one line of single spaces', () => {
    expect(tipText('  Harry \n  Whitfield ')).toBe('Harry Whitfield')
    expect(tipText(null)).toBe('')
  })

  it('stop at 240 characters with an ellipsis', () => {
    const text = tipText('a'.repeat(400))
    expect(text).toHaveLength(240)
    expect(text.endsWith('…')).toBe(true)
  })
})
