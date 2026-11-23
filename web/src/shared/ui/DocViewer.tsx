import { useEffect, useRef, useState } from 'react'
import { sayWhere, zoomed, type Box, type Doc, type DocSet, type Target } from '@/shared/lib/docView'
import { cn } from '@/shared/lib/cn'
import { Anchor } from './Anchor'
import { Btn, IconButton } from './Button'
import { Glyph } from './IntentIcon'
import { Seg } from './Seg'

const pct = (n: number) => `${Math.round(n * 1000) / 10}%`
const place = (b: Box) => ({ left: pct(b[0]), top: pct(b[1]), width: pct(b[2] - b[0]), height: pct(b[3] - b[1]) })
const tabOf = (d: Doc) => (d.pages.length > 1 ? `${d.tab} · ${d.pages.length} pages` : d.tab)
const SCANNED = 'A scanned page. Press “Sharpen” to make it easier to read.'

export default function DocViewer({ set, target, spots, onPoint }: { set: DocSet; target: Target | null; spots: readonly Target[]; onPoint: (key: string) => void }) {
  const [chosen, setChosen] = useState(() => (target && set.docs.some((d) => d.id === target.document) ? target.document : (set.docs[0]?.id ?? '')))
  const [seen, setSeen] = useState(target)
  const [page, setPage] = useState(target?.page ?? 1)
  const [zoom, setZoom] = useState(1)
  const [sharp, setSharp] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  if (target !== seen) {
    setSeen(target)
    if (target && set.docs.some((d) => d.id === target.document)) {
      setChosen(target.document)
      if (target.page) setPage(target.page)
    }
  }
  const doc = set.docs.find((d) => d.id === chosen) ?? set.docs[0]
  const lit = target && doc && target.document === doc.id ? target : null
  const scanned = !!doc?.pages.some((p) => p.scanned)

  useEffect(() => {
    const b = box.current
    const el = b?.querySelector<HTMLElement>('[data-lit]')
    if (!b || !el) return
    const top = el.getBoundingClientRect().top - b.getBoundingClientRect().top + b.scrollTop - b.clientHeight / 3
    b.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [lit, chosen])

  const pick = (id: string) => {
    setChosen(id)
    setPage(1)
    box.current?.scrollTo({ top: 0 })
  }
  const goTo = (n: number) => {
    setPage(n)
    const b = box.current
    const el = b?.querySelector<HTMLElement>(`[data-page="${n}"]`)
    if (b && el) b.scrollTo({ top: el.offsetTop })
  }
  const onScroll = () => {
    const b = box.current
    if (!b) return
    const els = [...b.querySelectorAll<HTMLElement>('[data-page]')]
    const at = els.filter((el) => el.offsetTop <= b.scrollTop + b.clientHeight / 3).pop()
    if (at) setPage(Number(at.dataset.page))
  }

  if (!doc) return <p className="p-4 text-sm">There are no documents to show.</p>
  const mine = spots.filter((s) => s.document === doc.id && s.box)

  return (
    <section aria-label="Client documents" className="flex h-full min-h-0 flex-col bg-surface2">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-2.5 py-2">
        <Seg label="Documents" options={set.docs.map((d) => [d.id, tabOf(d)] as const)} value={doc.id} onChange={pick} />
        <span className="flex flex-1 flex-wrap items-center justify-end gap-1">
          <IconButton size="icon" label="Zoom out" disabled={zoom <= 0.7} why="This is as small as the page goes." onClick={() => setZoom(zoomed(zoom, -1))}>
            <Glyph>
              <path d="M3 8h10" />
            </Glyph>
          </IconButton>
          <span className="w-11 text-center text-13 tabular-nums" aria-live="polite">
            {Math.round(zoom * 100)}%
          </span>
          <IconButton size="icon" label="Zoom in" disabled={zoom >= 2} why="This is as large as the page goes." onClick={() => setZoom(zoomed(zoom, 1))}>
            <Glyph>
              <path d="M8 3v10M3 8h10" />
            </Glyph>
          </IconButton>
          {scanned ? (
            <Btn size="sm" variant="outline" aria-pressed={sharp} onClick={() => setSharp(!sharp)}>
              Sharpen
            </Btn>
          ) : null}
        </span>
        {set.files.length ? (
          <span className="flex basis-full flex-wrap gap-x-3 text-13">
            {set.files.map((f) => (
              <Anchor key={f.href} href={f.href} download={f.name}>
                Download {f.name}
              </Anchor>
            ))}
          </span>
        ) : null}
      </div>
      <p className="bg-warning-soft px-3 py-1.5 text-13 text-foreground" aria-live="polite">
        {!target && scanned ? SCANNED : sayWhere(target, set)}
      </p>
      <div className="flex min-h-0 flex-1">
        {doc.pages.length > 1 ? (
          <nav aria-label="Pages" className="flex w-14 flex-none flex-col gap-2 overflow-auto py-3 pl-2.5">
            {doc.pages.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-label={`Go to page ${p.number}`}
                aria-current={page === p.number || undefined}
                onClick={() => goTo(p.number)}
                className={cn('relative grid w-10 flex-none place-items-center overflow-hidden rounded-xs border border-border bg-paper text-13 text-paper-ink', page === p.number && 'ring-2 ring-primary')}
                style={{ aspectRatio: p.ratio }}
              >
                {p.thumb ? <img src={p.thumb} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : p.number}
              </button>
            ))}
          </nav>
        ) : null}
        <div ref={box} onScroll={onScroll} role="region" aria-label={`${doc.tab}, scrolls`} tabIndex={0} className="relative min-w-0 flex-1 overflow-auto p-3">
          {doc.note ? (
            <p className="mb-3 rounded-ctl bg-card p-3 text-sm">
              {doc.note}{' '}
              {doc.download ? (
                <Anchor href={doc.download.href} download={doc.download.name}>
                  Download {doc.download.name}
                </Anchor>
              ) : null}
            </p>
          ) : null}
          {doc.kind === 'email' ? (
            <div className="rounded-xs border border-border bg-card p-4 text-sm" style={{ width: `${zoom * 100}%` }}>
              {doc.text.map((t, i) => (
                <p key={i} data-lit={lit?.line === i ? '' : undefined} className={cn('min-h-[1lh] px-1', lit?.line === i && 'bg-warning-soft')}>
                  {t}
                </p>
              ))}
            </div>
          ) : (
            doc.pages.map((p) => {
              const here = lit?.page === p.number
              return (
                <div
                  key={p.id}
                  data-page={p.number}
                  data-lit={here && !lit?.box ? '' : undefined}
                  className={cn('@container relative mb-3 overflow-hidden border border-border bg-paper text-paper-ink', sharp && p.scanned && 'tf-doc__sharp', here && !lit?.box && 'ring-3 ring-primary')}
                  style={{ aspectRatio: p.ratio, width: `${zoom * 100}%` }}
                >
                  {p.image ? (
                    <img src={p.image} alt={`${doc.tab}, page ${p.number}`} loading="lazy" className="absolute inset-0 size-full" />
                  ) : (
                    p.lines.map((l, i) => (
                      <span key={i} className="absolute text-[length:2.2cqi] leading-tight" style={place(l.b)}>
                        {l.t}
                      </span>
                    ))
                  )}
                  {mine
                    .filter((s) => s.page === p.number)
                    .map((s) => (
                      <span key={s.key} aria-hidden="true" className="tf-doc__spot" style={place(s.box as Box)} onPointerEnter={() => onPoint(s.key)} />
                    ))}
                  {here && lit?.box ? <span data-lit="" aria-hidden="true" className="tf-doc__mark" style={place(lit.box)} /> : null}
                </div>
              )
            })
          )}
        </div>
      </div>
    </section>
  )
}
