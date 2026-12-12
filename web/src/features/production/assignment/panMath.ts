export interface View {
  x: number
  y: number
  k: number
}

export interface Size {
  w: number
  h: number
}

export const MIN_ZOOM = 0.25

export const MAX_ZOOM = 4

export const ZOOM_STEP = 1.25

const PAN_STEP = 48

const KEEP = 64

export const clampZoom = (k: number): number => (Number.isFinite(k) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k)) : 1)

const within = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)))

export function clampPan(view: View, box: Size, content: Size): View {
  const k = clampZoom(view.k)
  const keepX = Math.min(KEEP, box.w / 2, (content.w * k) / 2)
  const keepY = Math.min(KEEP, box.h / 2, (content.h * k) / 2)
  return {
    k,
    x: within(view.x, keepX - content.w * k, box.w - keepX),
    y: within(view.y, keepY - content.h * k, box.h - keepY),
  }
}

export function zoomAt(view: View, factor: number, px: number, py: number): View {
  const k = clampZoom(view.k * factor)
  const r = k / view.k
  return { k, x: px - (px - view.x) * r, y: py - (py - view.y) * r }
}

export function fitView(box: Size, content: Size): View {
  if (box.w <= 0 || box.h <= 0 || content.w <= 0 || content.h <= 0) return { x: 0, y: 0, k: 1 }
  const k = clampZoom(Math.min(box.w / content.w, box.h / content.h))
  return { k, x: (box.w - content.w * k) / 2, y: (box.h - content.h * k) / 2 }
}

export function panBy(view: View, dx: number, dy: number): View {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

export function pinch(view: View, from: readonly [{ x: number; y: number }, { x: number; y: number }], to: readonly [{ x: number; y: number }, { x: number; y: number }]): View {
  const gap = (p: typeof from) => Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
  const mid = (p: typeof from) => ({ x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 })
  const was = gap(from)
  const a = mid(from)
  const b = mid(to)
  const zoomed = was > 0 ? zoomAt(view, gap(to) / was, a.x, a.y) : view
  return panBy(zoomed, b.x - a.x, b.y - a.y)
}

export type PanKey = { zoom: number } | { pan: [number, number] } | 'fit'

export function keyAction(key: string): PanKey | null {
  if (key === '+' || key === '=') return { zoom: ZOOM_STEP }
  if (key === '-' || key === '_') return { zoom: 1 / ZOOM_STEP }
  if (key === '0') return 'fit'
  if (key === 'ArrowLeft') return { pan: [PAN_STEP, 0] }
  if (key === 'ArrowRight') return { pan: [-PAN_STEP, 0] }
  if (key === 'ArrowUp') return { pan: [0, PAN_STEP] }
  if (key === 'ArrowDown') return { pan: [0, -PAN_STEP] }
  return null
}

export const wheelFactor = (deltaY: number): number => Math.exp(-Math.max(-100, Math.min(100, deltaY)) * 0.002)
