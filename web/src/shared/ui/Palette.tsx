import { useEffect, useRef, useState, type RefObject } from 'react'
import { Dialog, DialogContent, DialogTitle } from './primitives/dialog'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './primitives/command'

export interface PaletteItem {
  key: string
  label: string
  hint: string
}

export interface PaletteGroup {
  heading: string
  total: number
  items: PaletteItem[]
}

interface Choices {
  label: string
  placeholder: string
  groups: (search: string) => PaletteGroup[]
  useExtra?: (search: string) => PaletteGroup[]
  onPick: (key: string) => void
}

const pointAtSelected = (box: HTMLElement) => {
  const input = box.querySelector('[cmdk-input]')
  const id = box.querySelector('[cmdk-item][aria-selected="true"]')?.id
  if (!input || (input.getAttribute('aria-activedescendant') ?? undefined) === id) return
  if (id) input.setAttribute('aria-activedescendant', id)
  else input.removeAttribute('aria-activedescendant')
}

const noExtra = (): PaletteGroup[] => []

function Choose({ label, placeholder, groups, useExtra = noExtra, onPick }: Choices) {
  const [search, setSearch] = useState('')
  const extra = useExtra(search)
  const shown = groups(search)
  const merged = extra.length ? [...shown.slice(0, shown.findIndex((g) => g.heading === 'Pages') + 1 || shown.length), ...extra, ...shown.slice(shown.findIndex((g) => g.heading === 'Pages') + 1 || shown.length)] : shown
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const box = root.current
    if (!box) return
    const watch = new MutationObserver(() => pointAtSelected(box))
    watch.observe(box, { subtree: true, attributes: true, attributeFilter: ['aria-selected', 'aria-activedescendant'] })
    pointAtSelected(box)
    return () => watch.disconnect()
  }, [])

  return (
    <Command ref={root} label={label} shouldFilter={false} loop>
      <div className="flex items-center gap-3 border-b border-border px-4.5">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden className="size-4.5 flex-none">
          <path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35" />
        </svg>
        <CommandInput value={search} onValueChange={setSearch} placeholder={placeholder} className="border-0 px-0 py-3.5 text-base" />
      </div>
      <CommandList>
        <CommandEmpty>Nothing matches “{search}”.</CommandEmpty>
        {merged.map((g) => (
          <CommandGroup
            key={g.heading}
            heading={g.total > g.items.length ? `${g.heading} · ${g.items.length} of ${g.total}` : g.heading}
          >
            {g.items.map((item) => (
              <CommandItem
                key={item.key}
                value={item.key}
                className="flex items-center gap-3 pointer-coarse:min-h-11"
                onSelect={() => onPick(item.key)}
              >
                <span className="min-w-0 whitespace-normal">{item.label}</span>
                <span className="ml-auto shrink-0 text-13">{item.hint}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
      <p className="flex flex-wrap gap-x-4 gap-y-1 border-t border-border px-4.5 py-2.5 text-xs pointer-coarse:hidden" aria-hidden>
        <span>
          <kbd className="tf-kbd">↑</kbd> <kbd className="tf-kbd">↓</kbd> to move
        </span>
        <span>
          <kbd className="tf-kbd">Enter</kbd> to open
        </span>
        <span>
          <kbd className="tf-kbd">Esc</kbd> to close
        </span>
      </p>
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
  const opener = useRef<HTMLElement | null>(null)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        className="mt-[10vh] max-w-[560px] self-start overflow-hidden max-[639px]:mt-0 max-[639px]:rounded-t-none max-[639px]:rounded-b-dialog max-[639px]:[animation-name:tf-fade-in] max-[639px]:before:hidden"
        onOpenAutoFocus={() => {
          opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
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
          onPick={(key) => {
            picked.current = true
            onOpenChange(false)
            onPick(key)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
