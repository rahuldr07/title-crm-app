import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { cn } from '@/shared/lib/cn'
import { monoFace, useBound, useName, type SelectProps } from './Controls'
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from './primitives/command'
import { Popover, PopoverContent, PopoverTrigger } from './primitives/popover'
import { Chevron, triggerLook } from './primitives/select'

const layer = 'col-start-1 row-start-1 overflow-hidden whitespace-nowrap'

const contains = (_: string, search: string, keywords?: string[]) =>
  keywords?.some((k) => k.toLowerCase().includes(search.trim().toLowerCase())) ? 1 : 0

const point = (box: HTMLInputElement | null, lit: string, reveal = false) => {
  const list = box && document.getElementById(box.getAttribute('aria-controls') ?? '')
  const item = list?.querySelector(`[cmdk-item][data-value="${lit}"]`)
  if (!box || !list || !item) return
  box.setAttribute('aria-activedescendant', item.id)
  if (reveal) list.scrollTop += item.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 3
}

export function Combobox<T extends string>({
  label,
  field,
  value,
  onChange,
  options,
  mono,
  className,
  placeholder,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: SelectProps<T> & { placeholder?: string }) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = useBound(field, { value, onChange })
  const current: unknown = bound ? bound.value : value
  const auto = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [heading, setHeading] = useState('')
  const [lit, setLit] = useState('')
  const at = options.findIndex(([v]) => v === current)

  useEffect(() => point(input.current, lit), [lit])

  const show = (on: boolean, typed = '') => {
    if (on) {
      setHeading(label ?? trigger.current?.labels?.[0]?.textContent ?? '')
      setLit(at < 0 ? '' : String(at))
    }
    setSearch(typed)
    setOpen(on)
  }
  const openOnKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') show(true)
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) show(true, e.key)
    else return
    e.preventDefault()
  }

  return (
    <Popover open={open} onOpenChange={(on) => show(on)} modal>
      <PopoverTrigger asChild>
        <button
          ref={(el) => {
            trigger.current = el
            bound?.ref(el)
          }}
          type="button"
          role="combobox"
          aria-expanded={open}
          className={cn(triggerLook, mono && monoFace, className)}
          onKeyDown={openOnKey}
          {...rest}
          {...(bound
            ? {
                onBlur: () => {
                  if (!open) bound.onBlur()
                },
              }
            : {})}
          {...name}
          id={name.id ?? auto}
        >
          <span className="grid min-w-0 flex-1">
            {options.map(([v, l], i) => (
              <span key={`${i}-${v}`} className={cn(layer, i !== at && 'invisible')}>
                {l}
              </span>
            ))}
            {at < 0 ? <span className={cn(layer, !current && 'text-foreground/70')}>{String(current ?? '') || placeholder}</span> : null}
          </span>
          <Chevron className="ml-3.5 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          input.current?.focus()
          point(input.current, lit, true)
        }}
      >
        <Command label={heading} filter={contains} value={lit} onValueChange={setLit}>
          <CommandInput ref={input} value={search} onValueChange={setSearch} placeholder="Type to filter" />
          <CommandList>
            <CommandEmpty>Nothing matches “{search}”.</CommandEmpty>
            {options.map(([v, l], i) => (
              <CommandItem
                key={`${i}-${v}`}
                value={String(i)}
                keywords={[typeof l === 'string' ? l : v]}
                data-state={i === at ? 'checked' : undefined}
                onSelect={() => {
                  (bound?.onChange ?? onChange)?.(v)
                  show(false)
                }}
              >
                {l}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
