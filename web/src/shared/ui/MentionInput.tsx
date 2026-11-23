import { useId, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type RefObject } from 'react'
import { cn } from '@/shared/lib/cn'
import { initials } from '@/shared/lib/format'
import { step, type Opt } from '@/shared/lib/listbox'

export interface Suggestions {
  at: number
  title: string
  options: Opt<string>[]
  person?: boolean
}

type Props = Omit<ComponentProps<'textarea'>, 'value' | 'onChange' | 'ref'> & {
  value: string
  onChange: (value: string) => void
  label: string
  suggest: (before: string) => Suggestions | null
  insert: (o: Opt<string>) => string
  inputRef?: RefObject<HTMLTextAreaElement | null>
}

export function MentionInput({ value, onChange, label, suggest, insert, inputRef, onKeyDown, className, ...rest }: Props) {
  const auto = useId()
  const own = useRef<HTMLTextAreaElement | null>(null)
  const box = inputRef ?? own
  const caret = useRef<number | null>(null)
  const [found, setFound] = useState<Suggestions | null>(null)
  const [active, setActive] = useState(0)
  const open = !!found?.options.length
  const lbId = `${auto}-lb`

  useLayoutEffect(() => {
    const at = caret.current
    if (at === null || !box.current) return
    caret.current = null
    box.current.setSelectionRange(at, at)
  }, [value, box])

  const look = (text: string, el: HTMLTextAreaElement) => {
    const next = suggest(text.slice(0, el.selectionStart ?? text.length))
    setFound(next)
    setActive(next ? step(next.options, -1, 1) : 0)
  }

  const pick = (i: number) => {
    const o = found?.options[i]
    const el = box.current
    if (!found || !o || o.disabled || !el) return
    const end = el.selectionStart ?? value.length
    const put = insert(o)
    caret.current = found.at + put.length
    onChange(value.slice(0, found.at) + put + value.slice(end))
    setFound(null)
  }

  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && found) {
      const go = (i: number) => {
        e.preventDefault()
        setActive(i)
      }
      if (e.key === 'ArrowDown') return go(step(found.options, active, 1))
      if (e.key === 'ArrowUp') return go(step(found.options, active, -1))
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && !e.nativeEvent.isComposing) {
        e.preventDefault()
        return pick(active)
      }
      if (e.key === 'Escape') {
        e.preventDefault()
        return setFound(null)
      }
    }
    onKeyDown?.(e)
  }

  return (
    <div className="relative">
      {open ? (
        <div className="absolute inset-x-0 bottom-full z-10 mb-1.5 rounded-card bg-card p-1.5 shadow-float">
          <div className="px-3 pt-1 pb-1.5 text-13 font-semibold text-ink2" id={`${lbId}-t`}>
            {found.title}
          </div>
          <div id={lbId} role="listbox" className="tf-listbox max-h-64" aria-labelledby={`${lbId}-t`}>
            {found.options.map((o, i) => (
              <div
                key={o.v}
                id={`${auto}-o${i}`}
                role="option"
                className="tf-option grid-cols-[minmax(0,1fr)_auto]"
                aria-selected={i === active}
                aria-disabled={o.disabled ? true : undefined}
                data-active={i === active ? '' : undefined}
                onPointerMove={() => i !== active && setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                <span className="tf-option__main">
                  {found.person ? <span className="tf-avatar tf-avatar--sm tf-avatar--brand">{initials(o.label)}</span> : null}
                  <span>
                    <span className="block overflow-hidden text-ellipsis">{o.label}</span>
                    {o.disabled || o.desc ? <span className="tf-option__desc">{o.disabled || o.desc}</span> : null}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      <textarea
        ref={box}
        role="combobox"
        aria-label={label}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? lbId : undefined}
        aria-activedescendant={open && active >= 0 ? `${auto}-o${active}` : undefined}
        className={cn('block w-full resize-none bg-transparent outline-none', className)}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          look(e.target.value, e.target)
        }}
        onSelect={(e) => found && look(e.currentTarget.value, e.currentTarget)}
        onBlur={() => setFound(null)}
        onKeyDown={keys}
        {...rest}
      />
    </div>
  )
}
