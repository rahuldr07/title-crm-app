import { use, useId, type KeyboardEvent } from 'react'
import { HUES, HUE_HEX, hueOf } from '@/shared/lib/hue'
import { FieldContext } from './fieldContext'
import { nameOf, type Named } from './naming'
import { Why } from './Why'

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
const LAST = HUES.length - 1

export function HuePicker({
  value,
  onChange,
  disabled,
  why,
  label,
  field,
}: Named & { value: string; onChange: (hex: string) => void; disabled?: boolean; why?: string }) {
  const uid = useId()
  const { 'aria-describedby': described, ...name } = nameOf({ label, field }, use(FieldContext))
  const on = hueOf(value)
  const reason = disabled && why ? `${uid}w` : undefined
  const none = on ? undefined : `${uid}n`
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = STEP[e.key]
    const at = on ? HUES.indexOf(on) : -1
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? LAST : !step ? -1 : at < 0 ? (step > 0 ? 0 : LAST) : (at + step + HUES.length) % HUES.length
    if (to < 0 || disabled) return
    e.preventDefault()
    const radios = e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')
    onChange(HUE_HEX[HUES[to]!])
    radios[to]?.focus()
  }
  return (
    <div className="tf-hue">
      <div role="radiogroup" {...name} aria-describedby={[described, none, reason].filter(Boolean).join(' ') || undefined} aria-disabled={disabled || undefined} onKeyDown={move}>
        {HUES.map((hue) => (
          <button key={hue} type="button" role="radio" aria-checked={hue === on} data-hue={hue} aria-disabled={disabled || undefined} tabIndex={hue === (on ?? HUES[0]) ? 0 : -1} onClick={() => disabled || onChange(HUE_HEX[hue])}>
            <i aria-hidden="true" />
            {hue[0]!.toUpperCase() + hue.slice(1)}
          </button>
        ))}
      </div>
      {none ? <p id={none}>No colour chosen. It shows as a plain pill.</p> : null}
      {reason ? <Why id={reason}>{why}</Why> : null}
    </div>
  )
}
