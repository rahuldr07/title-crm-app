import { Suspense, lazy, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSession } from '@/domain/auth/SessionProvider'
import { useMediaQuery } from '@/shared/hooks/useMediaQuery'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { docsKept, keepDocs, type DocSet, type Target } from '@/shared/lib/docView'
import { Btn, IconButton } from './Button'
import { Glyph } from './IntentIcon'
import { Loading, SkeletonLines } from './Skeleton'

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
  const [width, setWidth] = useState(() => docsKept(me.id).width)
  const was = useRef(open)
  useShortcuts(set ? { o: () => onOpen(!open) } : {})

  useEffect(() => {
    if (was.current === open) return
    was.current = open
    keepDocs(me.id, { closed: !open })
  }, [open, me.id])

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
      'pointerup',
      () => {
        bar.removeEventListener('pointermove', move)
        keepDocs(me.id, { width: last })
      },
      { once: true },
    )
  }
  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowLeft' ? 0.05 : e.key === 'ArrowRight' ? -0.05 : 0
    if (!by) return
    e.preventDefault()
    const next = resize(width + by)
    if (next !== undefined) keepDocs(me.id, { width: next })
  }

  const panel = set ? (
    <>
      <div className="flex flex-none items-center gap-2 border-b border-border bg-card px-2.5 py-1.5">
        <span className="flex-1 text-13 font-semibold">Client documents</span>
        {popOut && !phone ? (
          <Btn size="sm" variant="outline" onClick={() => window.open(popOut, 'titlecrm-form', 'popup,width=900,height=1000')}>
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
            aria-valuemin={20}
            aria-valuemax={70}
            aria-valuenow={Math.round(width * 100)}
            aria-valuetext={`${Math.round(width * 100)}% of the width`}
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
