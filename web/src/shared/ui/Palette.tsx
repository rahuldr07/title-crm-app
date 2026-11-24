import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Dialog, DialogContent, DialogTitle } from './primitives/dialog'
import { IconButton } from './Button'
import { holdPageBeneath } from './pressHold'
import { CloseX } from './DialogParts'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from './primitives/command'

export interface PaletteItem {
  key: string
  label: string
  hint: string
  sub?: string
  why?: readonly { label: string; value: string; whole?: boolean }[]
  pills?: readonly { text: string; tone?: 'bad' | 'warn' | 'ok' }[]
  locked?: boolean
}

export interface PaletteGroup {
  heading: string
  total: number
  items: PaletteItem[]
  more?: PaletteItem
}

export interface PaletteView {
  chips: readonly { label: string; onRemove: () => void }[]
  words: string
  tries: readonly { label: string; text: string }[]
  notes: readonly { tone: 'info' | 'lock'; body: ReactNode }[]
  groups: readonly PaletteGroup[]
  pending: string | null
  empty: ReactNode | null
  marks: readonly string[]
  waiting: boolean
}

type PaneAct = (go: () => void, leaves: boolean) => void

interface Choices {
  label: string
  placeholder: string
  search: string
  onSearch: (search: string) => void
  view: PaletteView
  onPick: (key: string, second: boolean) => void
  onMove?: () => void
  onHold?: () => Promise<string | null>
  preview?: (key: string | null, act: PaneAct) => ReactNode
  second?: string
}

const pointAtSelected = (box: HTMLElement) => {
  const input = box.querySelector('[cmdk-input]')
  const id = box.querySelector('[cmdk-item][aria-selected="true"]')?.id
  if (!input || (input.getAttribute('aria-activedescendant') ?? undefined) === id) return
  if (id) input.setAttribute('aria-activedescendant', id)
  else input.removeAttribute('aria-activedescendant')
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function Marked({ text, marks, whole }: { text: string; marks: readonly string[]; whole?: boolean | undefined }) {
  if (whole) return <mark>{text}</mark>
  if (!marks.length) return text
  const parts = text.split(
    new RegExp(
      `(${[...marks]
        .sort((a, b) => b.length - a.length)
        .map(escaped)
        .join('|')})`,
      'i',
    ),
  )
  return parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>))
}

function Row({
  item,
  marks,
  secondRef,
  onPick,
  onMore,
}: {
  item: PaletteItem
  marks: readonly string[]
  secondRef: RefObject<boolean>
  onPick: Choices['onPick']
  onMore?: ((item: PaletteItem, button: HTMLElement) => void) | undefined
}) {
  return (
    <div className="tf-search__line" role="presentation">
      <CommandItem
        value={item.key}
        className="tf-search__row"
        onSelect={() => {
          const twice = secondRef.current
          secondRef.current = false
          if (!item.locked) onPick(item.key, twice)
        }}
      >
        <span className="tf-search__body">
          <span className="tf-search__title">
            <Marked text={item.label} marks={marks} />
          </span>
          {item.sub ? <span className="tf-search__sub">{item.sub}</span> : null}
          {item.why?.slice(0, 2).map((w) => (
            <span key={w.label} className="tf-search__why">
              {w.label}: <Marked text={w.value} marks={marks} whole={w.whole} />
            </span>
          ))}
        </span>
        {item.pills?.length ? (
          <span className="tf-search__pills">
            {item.pills.map((p) => (
              <span key={p.text} className={`tf-search__pill${p.tone ? ` tf-search__pill--${p.tone}` : ''}`}>
                {p.text}
              </span>
            ))}
          </span>
        ) : null}
        <span className="tf-search__hint">{item.locked ? `Locked · ${item.hint}` : item.hint}</span>
      </CommandItem>
        {onMore ? (
          <IconButton
            className="tf-search__more"
            size="icon"
            label={`More about ${item.label}`}
            onClick={(e) => {
              e.stopPropagation()
              onMore(item, e.currentTarget)
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}
          >
            <span aria-hidden>⋮</span>
          </IconButton>
        ) : null}
    </div>
  )
}

function Choose({ label, placeholder, search, onSearch, view, onPick, onMove, onHold, preview, second, act, onClose }: Choices & { act: PaneAct; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<string | null>(null)
  const shown = view.groups.some((g) => [...g.items, ...(g.more ? [g.more] : [])].some((i) => i.key === at)) ? at : null
  const secondRef = useRef(false)
  const moved = useRef(false)
  const [sheet, setSheet] = useState<{ key: string; label: string } | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const [left, setLeft] = useState(false)

  useEffect(() => {
    moved.current = false
  }, [search])

  useEffect(() => {
    const box = root.current
    if (!box) return
    const watch = new MutationObserver(() => pointAtSelected(box))
    watch.observe(box, {
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-selected', 'aria-activedescendant'],
    })
    pointAtSelected(box)
    return () => watch.disconnect()
  }, [])

  const drop = (remove: () => void): void => {
    remove()
    root.current?.querySelector('input')?.focus()
  }

  const more = (item: PaletteItem, button: HTMLElement) => {
    opener.current = button
    setLeft(false)
    setSheet({ key: item.key, label: item.label })
  }

  return (
    <Command
      ref={root}
      label={label}
      shouldFilter={false}
      loop
      value={at ?? ''}
      onValueChange={setAt}
      onKeyUp={() => {
        secondRef.current = false
      }}
      onKeyDown={(e) => {
        secondRef.current = e.key === 'Enter' && (e.ctrlKey || e.metaKey)
        if (e.key === 'Enter' && view.waiting && onHold) {
          e.preventDefault()
          void onHold().then((key) => (key ? onPick(key, false) : root.current?.querySelector<HTMLElement>('[cmdk-item][aria-selected="true"]')?.click()))
        }
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !moved.current) {
          moved.current = true
          onMove?.()
        }
      }}
    >
      <div className="tf-search__field">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="tf-search__icon">
          <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />
        </svg>
        <CommandInput
          value={search}
          onValueChange={(text) => {
            moved.current = false
            onSearch(text)
          }}
          placeholder={placeholder}
          className="border-0 px-0 py-3.5 text-base"
        />
        <CloseX className="tf-search__close" onClick={onClose} />
      </div>
      {view.chips.length ? (
        <div className="tf-search__chips">
          <span>Read as</span>
          {view.chips.map((c) => (
            <button key={c.label} type="button" className="tf-search__chip" aria-label={`Remove ${c.label}`}
              onClick={() => drop(c.onRemove)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return
                e.preventDefault()
                e.stopPropagation()
                drop(c.onRemove)
              }}
            >
              {c.label}
              <span aria-hidden>×</span>
            </button>
          ))}
          {view.words ? <span>and the words “{view.words}”</span> : null}
        </div>
      ) : null}
      {!search && view.tries.length ? (
        <div className="tf-search__tries">
          <span>Try</span>
          {view.tries.map((t) => (
            <button key={t.label} type="button" className="tf-search__try" onClick={() => onSearch(t.text)}>
              {t.label}
            </button>
          ))}
        </div>
      ) : null}
      <div role="status">
        {view.notes.map((n, i) => (
          <p key={i} className={`tf-search__note tf-search__note--${n.tone}`}>
            {n.body}
          </p>
        ))}
      </div>
      <div className="tf-search__main">
        <CommandList className="tf-search__list">
          {view.groups.map((g) => (
            <CommandGroup key={g.heading} heading={`${g.heading} · ${g.total}`}>
              {g.items.map((item) => (
                <Row key={item.key} item={item} marks={view.marks} secondRef={secondRef} onPick={onPick} onMore={preview ? more : undefined} />
              ))}
              {g.more ? <Row item={g.more} marks={[]} secondRef={secondRef} onPick={onPick} /> : null}
            </CommandGroup>
          ))}
        </CommandList>
        {preview ? (
          <aside className="tf-search__pane" aria-label="Preview" onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}>
            {preview(shown, act)}
          </aside>
        ) : null}
      </div>
      <div className="tf-search__status" role="status">
        {view.pending !== null ? (
          <>
            <p>{view.pending}</p>
            <span className="tf-skeleton tf-search__skel" />
            <span className="tf-skeleton tf-search__skel" />
          </>
        ) : view.groups.length === 0 && view.empty ? (
          view.empty
        ) : null}
      </div>
      <p className="tf-search__keys" aria-hidden>
        <span>
          <kbd className="tf-kbd">↑</kbd> <kbd className="tf-kbd">↓</kbd> move
        </span>
        <span>
          <kbd className="tf-kbd">Enter</kbd> open
        </span>
        {second ? (
          <span>
            <kbd className="tf-kbd">{second}</kbd> <kbd className="tf-kbd">Enter</kbd> second action
          </span>
        ) : null}
        <span>
          <kbd className="tf-kbd">Esc</kbd> clear
        </span>
      </p>
      {preview ? (
        <Dialog open={!!sheet} onOpenChange={(next) => !next && setSheet(null)}>
          <DialogContent
            aria-describedby={undefined}
            onKeyDown={(e) => e.stopPropagation()}
            onCloseAutoFocus={(e) => {
              e.preventDefault()
              if (!left && opener.current?.isConnected) opener.current.focus({ preventScroll: true })
            }}
          >
            <DialogTitle className="sr-only">More about {sheet?.label}</DialogTitle>
            <aside className="tf-search__pane tf-search__pane--sheet" aria-label="Preview">
              {preview(sheet?.key ?? null, (go, leaves) => {
                setLeft(true)
                act(go, leaves)
              })}
            </aside>
          </DialogContent>
        </Dialog>
      ) : null}
    </Command>
  )
}

export function Palette({
  open,
  onOpenChange,
  title,
  onPick,
  onClosed,
  landing,
  ...choices
}: Choices & {
  open: boolean
  onOpenChange: (open: boolean) => void
  onClosed?: () => void
  title: string
  landing: RefObject<HTMLElement | null>
}) {
  const picked = useRef(false)
  useEffect(() => (open ? holdPageBeneath : undefined), [open])
  const opener = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="tf-search"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
        }}
        onEscapeKeyDown={(e) => {
          if (!choices.search) return
          e.preventDefault()
          choices.onSearch('')
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          const back = picked.current || !opener.current?.isConnected ? landing.current : opener.current
          picked.current = false
          back?.focus({ preventScroll: true })
          onClosed?.()
        }}
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <Choose
          {...choices}
          onClose={() => onOpenChange(false)}
          act={(go, leaves) => {
            picked.current = leaves
            onOpenChange(false)
            go()
          }}
          onPick={(key, second) => {
            picked.current = true
            onOpenChange(false)
            onPick(key, second)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
