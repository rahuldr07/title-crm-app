import { describe, expect, it } from 'vitest'
import { clampPan, clampZoom, fitView, keyAction, MAX_ZOOM, MIN_ZOOM, panBy, pinch, wheelFactor, zoomAt } from '@/features/production/assignment/panMath'

const BOX = { w: 1000, h: 600 }
const CHART = { w: 1400, h: 800 }

describe('the enlarged chart’s pan and zoom', () => {
  it('keeps the zoom between its limits', () => {
    expect(clampZoom(10)).toBe(MAX_ZOOM)
    expect(clampZoom(0.01)).toBe(MIN_ZOOM)
    expect(clampZoom(1.5)).toBe(1.5)
    expect(clampZoom(Number.NaN)).toBe(1)
  })

  it('zooms about the pointer, so the point under it stays put', () => {
    const view = { x: 40, y: -20, k: 1 }
    const at = { x: 300, y: 200 }
    const zoomed = zoomAt(view, 2, at.x, at.y)
    expect(zoomed.k).toBe(2)
    const before = { x: (at.x - view.x) / view.k, y: (at.y - view.y) / view.k }
    const after = { x: (at.x - zoomed.x) / zoomed.k, y: (at.y - zoomed.y) / zoomed.k }
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('stops at the limit without moving the point under the pointer', () => {
    const zoomed = zoomAt({ x: 0, y: 0, k: 3 }, 4, 100, 100)
    expect(zoomed.k).toBe(MAX_ZOOM)
    expect((100 - zoomed.x) / zoomed.k).toBeCloseTo(100 / 3)
  })

  it('fits the whole chart in the box and centres it', () => {
    const view = fitView(BOX, CHART)
    expect(view.k).toBeCloseTo(1000 / 1400)
    expect(view.x).toBeCloseTo(0)
    expect(view.y).toBeCloseTo((600 - 800 * (1000 / 1400)) / 2)
    expect(fitView({ w: 0, h: 0 }, CHART)).toEqual({ x: 0, y: 0, k: 1 })
    expect(fitView({ w: 100, h: 100 }, { w: 10000, h: 10000 }).k).toBe(MIN_ZOOM)
  })

  it('never lets the chart be dragged out of sight', () => {
    const far = clampPan({ x: 5000, y: -5000, k: 1 }, BOX, CHART)
    expect(far.x).toBe(1000 - 64)
    expect(far.y).toBe(64 - 800)
    const near = clampPan(panBy({ x: 10, y: 10, k: 1 }, 5, -5), BOX, CHART)
    expect(near).toEqual({ x: 15, y: 5, k: 1 })
  })

  it('pinches: spreading two fingers zooms in about their middle and moving them pans', () => {
    const view = { x: 0, y: 0, k: 1 }
    const spread = pinch(view, [{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 50, y: 100 }, { x: 250, y: 100 }])
    expect(spread.k).toBe(2)
    expect((150 - spread.x) / spread.k).toBeCloseTo(150)
    const moved = pinch(view, [{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 130, y: 110 }, { x: 230, y: 110 }])
    expect(moved).toEqual({ x: 30, y: 10, k: 1 })
  })

  it('reads plus, minus, zero and the arrows, and a wheel scroll up as zoom in', () => {
    expect(keyAction('+')).toEqual({ zoom: 1.25 })
    expect(keyAction('=')).toEqual({ zoom: 1.25 })
    expect(keyAction('-')).toEqual({ zoom: 0.8 })
    expect(keyAction('0')).toBe('fit')
    expect(keyAction('ArrowLeft')).toEqual({ pan: [48, 0] })
    expect(keyAction('ArrowDown')).toEqual({ pan: [0, -48] })
    expect(keyAction('Escape')).toBeNull()
    expect(wheelFactor(-100)).toBeGreaterThan(1)
    expect(wheelFactor(100)).toBeLessThan(1)
    expect(wheelFactor(-10000)).toBe(wheelFactor(-100))
  })
})
