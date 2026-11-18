import { Fragment, useEffect, useId, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react'
import { cn } from '@/shared/lib/cn'
import { initials } from '@/shared/lib/format'
import { filterOpts, needsSearch, step, summarise, type Opt } from '@/shared/lib/listbox'
import { monoFace, useBound, useFieldRef, useName, type Own } from './binding'
import { Btn } from './Button'
import type { Named } from './naming'
import { buttonVariants } from './primitives/button'
import { Popover, PopoverPanel, PopoverTrigger } from './primitives/popover'
import { Check, Chevron } from './primitives/select'
import { Why } from './Why'

export type ListOpt<T extends string> = Opt<T> & { avatar?: string; load?: { done: number; target: number; over: boolean } }

type Entry<T extends string> = ListOpt<T> | readonly [T, string]

type Single<T extends string> = { multi?: false; value?: T; onChange?: (value: T) => void }
type Multi<T extends string> = { multi: true; value: T[]; onChange: (value: T[]) => void }

export type ComboboxProps<T extends string> = Own<Omit<ComponentProps<'button'>, 'value' | 'onChange' | 'children' | 'placeholder'>> &
  Named & {
    options: readonly Entry<T>[]
    placeholder?: string
    search?: boolean
    why?: string | undefined
    facet?: boolean | 'pill'
    mono?: boolean
    className?: string
    done?: string
  } & (Single<T> | Multi<T>)

const PILL = buttonVariants({ variant: 'pill' })

const plain = <T extends string>(o: Entry<T>): ListOpt<T> => ('v' in o ? o : { v: o[0], label: o[1] })

const typed = (e: KeyboardEvent) => e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey

function Mark({ children }: { children: string }) {
  return <span className="tf-avatar tf-avatar--sm tf-avatar--brand">{initials(children)}</span>
}

function Plus() {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
      <path d="M8 3v10M3 8h10" />
    </svg>
  )
}

function Meta({ o }: { o: ListOpt<string> }) {
  if (o.meta == null && !o.load) return null
  const bars = o.load ? Math.floor(Math.min(1, o.load.target > 0 ? o.load.done / o.load.target : 1) * 5) : 0
  return (
    <span className="tf-option__meta" data-tone={o.load?.over ? 'warn' : undefined}>
      {o.load && !o.disabled ? (
        <span className="tf-load" aria-hidden>
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} data-on={i < bars ? '' : undefined} />
          ))}
        </span>
      ) : null}
      {o.meta}
    </span>
  )
}

export function Combobox<T extends string>({
  label,
  field,
  options,
  placeholder,
  search,
  why,
  facet,
  mono,
  className,
  done,
  id,
  disabled,
  multi,
  value,
  onChange,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: ComboboxProps<T>) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = useBound(field, { value, onChange })
  const fieldRef = useFieldRef(field)
  const auto = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const tabbed = useRef(false)
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(-1)

  const opts = options.map(plain)
  const current: unknown = bound ? bound.value : value
  const chosen = multi ? (current as T[]) : opts.some((o) => o.v === current) ? [current as T] : []
  const searchable = search ?? needsSearch(opts.length)
  const shown = filterOpts(opts, q)
  const picked = chosen.length === 1 && !multi ? opts.find((o) => o.v === chosen[0]) : undefined
  const text = multi || !picked ? summarise(opts, chosen) : picked.label
  const lbId = `${auto}-lb`
  const gate = disabled ? { disabled: true, 'aria-describedby': why ? `${auto}-why` : describedBy } : {}
  const known = label ?? ''
  const emit = (next: T | T[]) => ((bound?.onChange ?? onChange) as ((v: T | T[]) => void) | undefined)?.(next)

  useEffect(() => {
    if (!open) return
    const host = input.current ?? list.current
    const el = active < 0 ? null : document.getElementById(`${auto}-o${active}`)
    if (!el) return host?.removeAttribute('aria-activedescendant')
    el.scrollIntoView?.({ block: 'nearest' })
    host?.setAttribute('aria-activedescendant', el.id)
  }, [open, active, auto, shown.length])

  const show = (on: boolean, typedKey = '') => {
    setOpen(on)
    if (!on) return
    const all = filterOpts(opts, searchable ? typedKey : '')
    setQ(searchable ? typedKey : '')
    const hit = !searchable && typedKey ? all.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(typedKey.toLowerCase())) : -1
    const first = all.findIndex((o) => chosen.includes(o.v) && !o.disabled)
    setActive(hit >= 0 ? hit : first >= 0 ? first : step(all, -1, 1))
  }

  const pick = (i: number) => {
    const o = shown[i]
    if (!o || o.disabled) return
    if (multi) {
      emit(chosen.includes(o.v) ? chosen.filter((x) => x !== o.v) : [...chosen, o.v])
      setActive(i)
      return
    }
    emit(facet && chosen[0] === o.v ? ('' as T) : o.v)
    setOpen(false)
  }

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') show(true)
    else if (typed(e)) show(true, e.key)
    else return
    e.preventDefault()
  }

  const onPanelKey = (e: KeyboardEvent) => {
    const go = (i: number) => {
      e.preventDefault()
      setActive(i)
    }
    if (e.key === 'Tab') {
      tabbed.current = true
      trigger.current?.focus()
      setOpen(false)
    }
    else if (e.key === 'ArrowDown') go(step(shown, active, 1))
    else if (e.key === 'ArrowUp') go(step(shown, active, -1))
    else if (e.key === 'Home' && !searchable) go(step(shown, -1, 1))
    else if (e.key === 'End' && !searchable) go(step(shown, 0, -1))
    else if (e.key === 'Enter' && (e.target === input.current || e.target === list.current)) {
      e.preventDefault()
      pick(active)
    } else if (e.key === ' ' && !searchable && e.target === list.current) {
      e.preventDefault()
      pick(active)
    } else if (!searchable && typed(e) && e.target === list.current) {
      const i = shown.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(e.key.toLowerCase()))
      if (i >= 0) go(i)
    }
  }

  let group: string | undefined
  const asPill = facet === 'pill'
  const button = (
    <button
      ref={(el) => {
        trigger.current = el
        ;(bound?.ref ?? fieldRef)?.(el)
      }}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-controls={open ? lbId : undefined}
      className={cn(asPill ? PILL : facet ? 'tf-facet' : 'tf-trigger', mono && monoFace, className)}
      data-on={chosen.length > 0 ? '' : undefined}
      onKeyDown={onTriggerKey}
      {...rest}
      {...(bound ? { onBlur: () => !open && bound.onBlur() } : {})}
      {...name}
      {...gate}
      id={name.id ?? auto}
    >
      {asPill ? (
        <>
          {chosen.length ? text : label}
          <Chevron />
        </>
      ) : facet ? (
        <>
          {chosen.length ? <Chevron /> : <Plus />}
          {label}
          {chosen.length ? <span className="tf-facet__val">{text}</span> : null}
        </>
      ) : (
        <>
          <span className="tf-trigger__value" data-empty={text ? undefined : ''}>
            {picked?.avatar ? <Mark>{picked.avatar}</Mark> : null}
            {text || placeholder || 'Choose'}
          </span>
          <Chevron className="tf-trigger__chev" />
        </>
      )}
    </button>
  )

  return (
    <>
      <Popover open={open && !disabled} onOpenChange={(on) => show(on)}>
        <PopoverTrigger asChild>{button}</PopoverTrigger>
        <PopoverPanel
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(input.current ?? list.current)?.focus()
          }}
          onCloseAutoFocus={(e) => {
            if (tabbed.current) e.preventDefault()
            tabbed.current = false
          }}
          onKeyDown={onPanelKey}
        >
          {searchable ? (
            <div className="tf-pop__search">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <circle cx="7" cy="7" r="4.5" />
                <path d="m10.5 10.5 3 3" />
              </svg>
              <input
                ref={input}
                type="text"
                role="combobox"
                aria-expanded="true"
                aria-autocomplete="list"
                aria-controls={lbId}
                aria-label={`Search ${known || 'options'}`}
                placeholder="Type to filter"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value)
                  setActive(step(filterOpts(opts, e.target.value), -1, 1))
                }}
              />
            </div>
          ) : null}
          <div
            ref={list}
            id={lbId}
            role="listbox"
            className="tf-listbox"
            tabIndex={searchable ? -1 : 0}
            aria-label={known || 'Options'}
            aria-multiselectable={multi ? true : undefined}
          >
            {shown.length ? (
              shown.map((o, i) => {
                const head = o.group && o.group !== group ? (group = o.group) : null
                return (
                  <Fragment key={`${i}-${o.v}`}>
                    {head ? (
                      <div className="tf-listbox__group" role="presentation">
                        {head}
                      </div>
                    ) : null}
                    <div
                      id={`${auto}-o${i}`}
                      role="option"
                      className="tf-option"
                      aria-selected={chosen.includes(o.v)}
                      aria-disabled={o.disabled ? true : undefined}
                      data-active={i === active ? '' : undefined}
                      onPointerMove={() => !o.disabled && i !== active && setActive(i)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => pick(i)}
                    >
                      <span className="tf-option__mark">
                        <Check />
                      </span>
                      <span className="tf-option__main">
                        {o.avatar ? <Mark>{o.avatar}</Mark> : null}
                        <span>
                          <span className="block overflow-hidden text-ellipsis">{o.label}</span>
                          {o.disabled || o.desc ? <span className="tf-option__desc">{o.disabled || o.desc}</span> : null}
                        </span>
                      </span>
                      <Meta o={o} />
                    </div>
                  </Fragment>
                )
              })
            ) : (
              <div className="tf-listbox__empty">Nothing matches “{q}”.</div>
            )}
          </div>
          {multi ? (
            <div className="tf-pop__foot">
              <span>{chosen.length} selected</span>
              <span className="flex gap-3">
                <Btn variant="ghost" size="sm" onClick={() => emit([])}>
                  Clear
                </Btn>
                <Btn size="sm" onClick={() => setOpen(false)}>
                  {done ?? 'Done'}
                </Btn>
              </span>
            </div>
          ) : null}
        </PopoverPanel>
      </Popover>
      {disabled && why ? <Why id={`${auto}-why`}>{why}</Why> : null}
    </>
  )
}
