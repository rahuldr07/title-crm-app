import { useId, useState } from 'react'
import { now } from '@/shared/lib/clock'
import { cn } from '@/shared/lib/cn'
import { currentDateFormat, fmtDate, iso, isDate, midnight, parseDate, toIst, TZ2, type TZ } from '@/shared/lib/format'
import { monoFace, useBound, useName } from './Controls'
import type { Named } from './naming'
import { Calendar } from './primitives/calendar'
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

export function DatePicker({ label, field, zone, value, onChange, min, max, id, placeholder, disabled, className }: DatePickerProps) {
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
  const labelId = !label && name.id ? `${name.id}-label` : undefined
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
        <span className="flex items-center gap-[8px] max-[820px]:in-[.fbar]:flex-[1_1_190px] max-[560px]:in-[.fbar]:basis-full">
          <span className={cn('relative min-w-0 flex-1', className)}>
            <InputBox
              ref={bound?.ref}
              className={cn(monoFace, 'pr-[38px] in-[.fbar]:w-full in-[.fbar]:min-w-0')}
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
                aria-label={label ? `Open calendar for ${label}` : labelId ? 'Open calendar for' : 'Open calendar'}
                aria-labelledby={labelId && `${buttonId} ${labelId}`}
                disabled={disabled}
                className="absolute inset-y-[3px] right-[3px] inline-flex w-[32px] items-center justify-center rounded-[7px] text-ink hover:bg-tint2 focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-default disabled:opacity-40"
              >
                <CalendarIcon />
              </button>
            </PopoverTrigger>
          </span>
          <span id={zoneId} className="shrink-0 text-label font-semibold">
            {zone}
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
