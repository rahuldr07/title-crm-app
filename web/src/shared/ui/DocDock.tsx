import { Icon } from '@/shared/ui/Icon'
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSession } from '@/domain/auth/SessionProvider'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { cn } from '@/shared/lib/cn'
import { DOCK_ROOM, docsKept, keepDocs, type DocSet, type Target } from '@/shared/lib/docView'
import { Btn, IconButton } from './Button'
import { focusablesIn } from './focusTrap'
import { Loading, SkeletonLines } from './Skeleton'
import { useUi } from './UiProvider'

const DocViewer = lazy(() => import('@/shared/ui/DocViewer'))

const fit = (f: number, width: number) => Math.min(0.7, Math.max(280 / width, f))

export function DocDock({
  set,
  target,
  spots,
  onPoint,
  open,
  onOpen,
  popOut,
  button = true,
  mainMin,
  children,
}: {
  set: DocSet | null
  target: Target | null
  spots: readonly Target[]
  onPoint: (key: string) => void
  open: boolean
  onOpen: (open: boolean) => void
  popOut: string | null
  button?: boolean
  mainMin?: number
  children: ReactNode
}) {
  const { me } = useSession()
  const phone = useMediaQuery('(max-width: 820px)')
  const row = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const { toast } = useUi()
  const [width, setWidth] = useState(() => docsKept(me.id).width)
  const [rowWidth, setRowWidth] = useState(0)
  const was = useRef(open)
  const opener = useRef<Element | null>(null)
  const keys = useMemo(() => (set ? { o: () => onOpen(!open) } : {}), [set, open, onOpen])
  useShortcuts(keys)
  const narrow = !phone && !!mainMin && rowWidth > 0 && rowWidth < DOCK_ROOM.panelPx + mainMin * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
  const overlay = phone || narrow
  const latest = useRef({ open, onOpen })
  const quiet = useRef(false)
  const shut = useRef(false)
  const wasNarrow = useRef(false)
  useLayoutEffect(() => {
    latest.current = { open, onOpen }
  })
  useLayoutEffect(() => {
    if (wasNarrow.current === narrow) return
    wasNarrow.current = narrow
    const now = latest.current
    if (narrow && now.open) {
      shut.current = true
      quiet.current = true
      now.onOpen(false)
    } else if (!narrow && shut.current && !now.open) {
      shut.current = false
      quiet.current = true
      now.onOpen(true)
    } else if (!narrow && now.open && (!document.activeElement || document.activeElement === document.body)) {
      const back = opener.current instanceof HTMLElement && opener.current.isConnected && opener.current !== document.body ? opener.current : document.querySelector<HTMLElement>('[aria-keyshortcuts="o"]')
      back?.focus()
    }
  }, [narrow])

  useEffect(() => {
    if (was.current === open) return
    was.current = open
    if (quiet.current) {
      quiet.current = false
      return
    }
    shut.current = false
    keepDocs(me.id, { closed: !open })
    if (open) opener.current = document.activeElement
    else if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus()
  }, [open, me.id])

  useLayoutEffect(() => {
    const box = row.current
    if (!box) return
    setRowWidth(box.getBoundingClientRect().width)
    const seen = new ResizeObserver(() => setRowWidth(box.getBoundingClientRect().width))
    seen.observe(box)
    return () => seen.disconnect()
  }, [])

  useEffect(() => {
    if (!popOut || typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('titlecrm.form')
    channel.postMessage({ path: popOut, target })
    channel.onmessage = (e: MessageEvent<{ ask?: string }>) => {
      if (e.data.ask === popOut) channel.postMessage({ path: popOut, target })
    }
    return () => channel.close()
  }, [popOut, target])

  const shown = !!set && open
  useEffect(() => {
    if (shown && overlay && !quiet.current) sheet.current?.focus()
  }, [shown, overlay])

  const resize = (f: number) => {
    const box = row.current
    if (!box) return
    const next = fit(f, box.getBoundingClientRect().width)
    setWidth(next)
    return next
  }
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const bar = e.currentTarget
    const box = row.current
    if (!box) return
    bar.setPointerCapture(e.pointerId)
    let last = width
    const move = (ev: globalThis.PointerEvent) => {
      const r = box.getBoundingClientRect()
      last = resize((r.right - ev.clientX) / r.width) ?? last
    }
    bar.addEventListener('pointermove', move)
    bar.addEventListener(
      'lostpointercapture',
      () => {
        bar.removeEventListener('pointermove', move)
        keepDocs(me.id, { width: last })
      },
      { once: true },
    )
  }
  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const to = { ArrowLeft: width + 0.05, ArrowRight: width - 0.05, Home: 0, End: 0.7 }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const next = resize(to)
    if (next !== undefined) keepDocs(me.id, { width: next })
  }
  const pop = () => {
    if (popOut && !window.open(popOut, 'titlecrm-form', 'popup,width=900,height=1000'))
      toast({ title: 'The form did not open in its own window', text: 'Your browser blocked the new window. Allow pop-ups for this site, then press Pop out again.', tone: 'warn' })
  }
  const trap = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') return onOpen(false)
    if (e.key !== 'Tab') return
    const all = focusablesIn(e.currentTarget)
    const [edge, to] = e.shiftKey ? [all[0], all.at(-1)] : [all.at(-1), all[0]]
    if (!to || (document.activeElement !== edge && document.activeElement !== e.currentTarget)) return
    e.preventDefault()
    to.focus()
  }
  const floor = Math.min(70, rowWidth ? Math.round((280 / rowWidth) * 100) : 20)
  const now = Math.round(Math.max(width * 100, floor))

  const panel = set ? (
    <>
      <div className="flex flex-none items-center gap-2 border-b border-border bg-card px-2.5 py-1.5">
        <span className="flex-1 text-13 font-semibold">Client documents</span>
        {popOut && !phone ? (
          <Btn size="sm" variant="outline" onClick={pop}>
            Pop out
          </Btn>
        ) : null}
        <IconButton size="icon" label="Close the form" onClick={() => onOpen(false)}>
          <Icon name="x" />
        </IconButton>
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        <Suspense
          fallback={
            <Loading className="p-4">
              <SkeletonLines lines={10} />
            </Loading>
          }
        >
          <DocViewer set={set} target={target} spots={spots} onPoint={onPoint} />
        </Suspense>
      </div>
    </>
  ) : null

  return (
    <div ref={row} className="flex items-start">
      <div className="min-w-0 flex-1">{children}</div>
      {shown && !overlay ? (
        <>
          <div
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize the form panel"
            aria-valuemin={floor}
            aria-valuemax={70}
            aria-valuenow={now}
            aria-valuetext={`${now}% of the width`}
            className="tf-doc__bar sticky top-(--topbar-height) h-[calc(100dvh-var(--topbar-height))]"
            onPointerDown={drag}
            onKeyDown={step}
          />
          <aside
            aria-label="The client's order form"
            className="sticky top-(--topbar-height) flex h-[calc(100dvh-var(--topbar-height)---spacing(4))] min-w-0 flex-col overflow-hidden rounded-card border border-border"
            style={{ flex: `0 0 clamp(280px, ${Math.round(width * 1000) / 10}%, ${mainMin ? `min(70%, calc(100% - ${mainMin}rem))` : '70%'})` }}
          >
            {panel}
          </aside>
        </>
      ) : null}
      {set && phone && button
        ? createPortal(
            <Btn className={cn('fixed right-[max(--spacing(4),env(safe-area-inset-right))] bottom-[calc(var(--bar-h)+var(--dock-h,0rem)+--spacing(2)+env(safe-area-inset-bottom))] z-(--z-sticky) shadow-float', open && 'invisible')} onClick={() => onOpen(true)}>
              Order form
            </Btn>,
            document.body,
          )
        : null}
      {shown && overlay
        ? createPortal(
            <div className={cn(narrow && 'fixed inset-0 z-(--z-overlay) flex justify-end bg-(--scrim)')} onClick={(e) => (e.target === e.currentTarget ? onOpen(false) : undefined)}>
              <div
                ref={sheet}
                role="dialog"
                aria-modal="true"
                aria-label="The client's order form"
                tabIndex={-1}
                className={
                  narrow
                    ? 'flex h-full w-[min(36rem,100%)] flex-col bg-background shadow-modal'
                    : 'fixed inset-0 z-(--z-overlay) flex flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]'
                }
                onKeyDown={trap}
              >
                {panel}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
