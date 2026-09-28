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
  onPick: (key: string) => void
}

const pointAtSelected = (box: HTMLElement) => {
  const input = box.querySelector('[cmdk-input]')
  const id = box.querySelector('[cmdk-item][aria-selected="true"]')?.id
  if (!input || (input.getAttribute('aria-activedescendant') ?? undefined) === id) return
  if (id) input.setAttribute('aria-activedescendant', id)
  else input.removeAttribute('aria-activedescendant')
}

function Choose({ label, placeholder, groups, onPick }: Choices) {
  const [search, setSearch] = useState('')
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
      <CommandInput value={search} onValueChange={setSearch} placeholder={placeholder} className="px-[18px] py-[14px] text-lead" />
      <CommandList>
        <CommandEmpty>Nothing matches “{search}”.</CommandEmpty>
        {groups(search).map((g) => (
          <CommandGroup
            key={g.heading}
            heading={g.total > g.items.length ? `${g.heading} · ${g.items.length} of ${g.total}` : g.heading}
          >
            {g.items.map((item) => (
              <CommandItem
                key={item.key}
                value={item.key}
                className="flex items-center gap-[12px]"
                onSelect={() => onPick(item.key)}
              >
                <span className="min-w-0 whitespace-normal">{item.label}</span>
                <span className="ml-auto shrink-0 text-label">{item.hint}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        ))}
      </CommandList>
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
        className="mt-[10vh] max-w-[560px] self-start overflow-hidden"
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
