import { use, useId, useState } from 'react'
import { now } from '@/shared/lib/clock'
import { cn } from '@/shared/lib/cn'
import { currentDateFormat, fmtDate, iso, isDate, midnight, parseDate, toIst, TZ2, type TZ } from '@/shared/lib/format'
import { useBound, useName } from './binding'
import { FieldContext } from './fieldContext'
import type { Named } from './naming'
import { Calendar } from './primitives/calendar'
import { Zone as ZoneMark } from './Zone'
import { Input as InputBox } from './primitives/input'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from './primitives/popover'

export type Zone = typeof TZ | typeof TZ2

type DatePickerProps = Named & {
  zone: Zone
  value?: Date | null
  onChange?: (day: Date | null) => void
  min?: Date
  max?: Date
  id?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  bar?: boolean
}

const read = (text: string): Date | null => (text.trim() ? parseDate(text) : null)

const keyOf = (d: Date | null | undefined): string => (!d ? '' : isDate(d) ? iso(d) : '?')

function CalendarIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <rect x="2" y="3" width="12" height="11" rx="2" />
      <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" />
    </svg>
  )
}

export function DatePicker({ label, field, zone, value, onChange, min, max, id, placeholder, disabled, className, bar }: DatePickerProps) {
  const zoneId = useId()
  const buttonId = useId()
  const bound = useBound(field, { value, onChange })
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<{ text: string; key: string; was: string } | null>(null)
  const held = keyOf(value)
  const text = bound
    ? String(bound.value ?? '')
    : draft && (draft.key === held || draft.was === held)
      ? draft.text
      : isDate(value)
        ? fmtDate(value)
        : ''
  const typed = read(text)
  const name = useName({ label, field }, id, undefined, !!typed && !isDate(typed))
  const fieldLabel = use(FieldContext)?.label
  const named = label ?? fieldLabel
  const labelId = !named && name.id ? `${name.id}-label` : undefined
  const today = midnight(zone === TZ2 ? toIst(now()) : now())

  const type = (next: string) => {
    if (bound) return bound.onChange(next)
    const day = read(next)
    setDraft({ text: next, key: keyOf(day), was: held })
    onChange?.(day)
  }
  const pick = (day: Date) => {
    setOpen(false)
    setDraft(null)
    if (bound) bound.onChange(fmtDate(day))
    else onChange?.(day)
  }

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverAnchor asChild>
        <span className={cn('flex items-center gap-2', bar && 'max-[820px]:flex-[1_1_190px] max-[560px]:basis-full')}>
          <span className={cn('relative min-w-0 flex-1', bar && 'min-w-(--control-w-sm)', className)}>
            <InputBox
              ref={bound?.ref}
              className={cn('tabular-nums', 'pr-[5rem]')}
              autoComplete="off"
              placeholder={placeholder ?? currentDateFormat()}
              disabled={disabled}
              value={text}
              onChange={(e) => type(e.target.value)}
              onBlur={() => {
                bound?.onBlur()
                if (draft && draft.key !== '?') setDraft(null)
              }}
              {...name}
              aria-describedby={[name['aria-describedby'], zoneId].filter(Boolean).join(' ')}
            />
            <PopoverTrigger asChild>
              <button
                type="button"
                id={buttonId}
                aria-label={named ? `Open calendar for ${named}` : labelId ? 'Open calendar for' : 'Open calendar'}
                aria-labelledby={labelId && `${buttonId} ${labelId}`}
                disabled={disabled}
                className="absolute inset-y-1 right-1 inline-flex w-8 items-center pointer-coarse:inset-y-0 pointer-coarse:right-0 pointer-coarse:w-11 justify-center rounded-sm text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-default disabled:opacity-40"
              >
                <CalendarIcon />
              </button>
            </PopoverTrigger>
            <span id={zoneId} className="pointer-events-none absolute inset-y-0 right-10 flex items-center text-13 font-semibold">
              <ZoneMark z={zone} />
            </span>
          </span>
        </span>
      </PopoverAnchor>
      <PopoverContent
        className="min-w-0"
        aria-label={`Choose a date, ${zone}`}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          if (e.target instanceof HTMLElement) e.target.querySelector<HTMLElement>('[role=grid] button[tabindex="0"]')?.focus()
        }}
      >
        <Calendar
          mode="single"
          required
          today={today}
          selected={isDate(typed) ? typed : undefined}
          defaultMonth={isDate(typed) ? typed : today}
          onSelect={pick}
          startMonth={min}
          {...(max ? { endMonth: max } : {})}
          disabled={[...(min ? [{ before: min }] : []), ...(max ? [{ after: max }] : [])]}
        />
      </PopoverContent>
    </Popover>
  )
}
