import { Suspense, lazy, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSession } from '@/domain/auth/SessionProvider'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { docsKept, keepDocs, type DocSet, type Target } from '@/shared/lib/docView'
import { Btn, IconButton } from './Button'
import { Glyph } from './IntentIcon'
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
  children,
}: {
  set: DocSet | null
  target: Target | null
  spots: readonly Target[]
  onPoint: (key: string) => void
  open: boolean
  onOpen: (open: boolean) => void
  popOut: string | null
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

  useEffect(() => {
    if (was.current === open) return
    was.current = open
    keepDocs(me.id, { closed: !open })
    if (open) opener.current = document.activeElement
    else if (opener.current instanceof HTMLElement && opener.current.isConnected) opener.current.focus()
  }, [open, me.id])

  useEffect(() => {
    const measure = () => setRowWidth(row.current?.getBoundingClientRect().width ?? 0)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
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
    if (shown && phone) sheet.current?.focus()
  }, [shown, phone])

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
  const floor = rowWidth ? Math.round((280 / rowWidth) * 100) : 20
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
          <Glyph>
            <path d="m4 4 8 8M12 4l-8 8" />
          </Glyph>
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
      {shown && !phone ? (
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
            className="sticky top-(--topbar-height) flex h-[calc(100dvh-var(--topbar-height))] min-w-0 flex-col"
            style={{ flex: `0 0 clamp(280px, ${Math.round(width * 1000) / 10}%, 70%)` }}
          >
            {panel}
          </aside>
        </>
      ) : null}
      {shown && phone
        ? createPortal(
            <div
              ref={sheet}
              role="dialog"
              aria-modal="true"
              aria-label="The client's order form"
              tabIndex={-1}
              className="fixed inset-0 z-(--z-overlay) flex flex-col bg-background"
              onKeyDown={(e) => {
                if (e.key === 'Escape') onOpen(false)
              }}
            >
              {panel}
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
