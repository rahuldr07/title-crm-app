import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Btn, IconButton } from '@/shared/ui/Button'
import { Icon } from '@/shared/ui/Icon'
import { clampPan, fitView, keyAction, panBy, pinch, wheelFactor, ZOOM_STEP, zoomAt, type Size, type View } from './panMath'

type Point = { x: number; y: number }

export function PanZoom({ width, height, label, tools, children }: { width: number; height: number; label: string; tools?: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, Point>())
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const content: Size = { w: width, h: height }
  const update = useCallback(
    (next: (v: View, size: Size) => View) => {
      const r = box.current?.getBoundingClientRect()
      const size = { w: r?.width ?? 0, h: r?.height ?? 0 }
      setView((v) => clampPan(next(v, size), size, { w: width, h: height }))
    },
    [width, height],
  )
  const fit = useCallback(() => update((_, size) => fitView(size, { w: width, h: height })), [update, width, height])
  useEffect(() => {
    const el = box.current
    if (!el) return
    let fitted = false
    const watch = new ResizeObserver(() => {
      if (fitted || !el.clientWidth || !el.clientHeight) return
      fitted = true
      fit()
    })
    watch.observe(el)
    return () => watch.disconnect()
  }, [fit])
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = el.getBoundingClientRect()
      update((v) => zoomAt(v, wheelFactor(e.deltaY), e.clientX - r.left, e.clientY - r.top))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [update])
  const local = (e: PointerEvent<HTMLDivElement>): Point => {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const zoomCentre = (factor: number) => update((v, size) => zoomAt(v, factor, size.w / 2, size.h / 2))
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, local(e))
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const held = pointers.current
    const was = held.get(e.pointerId)
    if (!was) return
    const now = local(e)
    const others = [...held].filter(([id]) => id !== e.pointerId)
    held.set(e.pointerId, now)
    const other = others[0]?.[1]
    if (other) update((v) => pinch(v, [was, other], [now, other]))
    else update((v) => panBy(v, now.x - was.x, now.y - was.y))
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const act = keyAction(e.key)
    if (!act || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (act === 'fit') fit()
    else if ('zoom' in act) zoomCentre(act.zoom)
    else update((v) => panBy(v, act.pan[0], act.pan[1]))
  }
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <IconButton size="icon" label="Zoom out" onClick={() => zoomCentre(1 / ZOOM_STEP)}>
          <Icon name="minus" size={20} />
        </IconButton>
        <span className="min-w-12 text-center text-13 tabular-nums" aria-live="polite">
          {Math.round(view.k * 100)}%
        </span>
        <IconButton size="icon" label="Zoom in" onClick={() => zoomCentre(ZOOM_STEP)}>
          <Icon name="plus" size={20} />
        </IconButton>
        <Btn variant="outline" size="sm" onClick={fit}>
          Fit to screen
        </Btn>
        {tools}
      </div>
      <div
        ref={box}
        role="group"
        aria-roledescription="movable chart"
        aria-label={`${label}. Drag to move. Plus and minus zoom, arrow keys move, 0 fits it to the screen.`}
        tabIndex={0}
        className="relative cursor-grab touch-none overflow-hidden rounded-card border border-border bg-card select-none focus-visible:shadow-ring focus-visible:outline-none active:cursor-grabbing"
        style={{ height: '70dvh', minHeight: '20rem' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div aria-hidden="true" className="absolute top-0 left-0 origin-top-left" style={{ width: content.w, height: content.h, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          {children}
        </div>
      </div>
    </div>
  )
}
