import { use, type CSSProperties, type ReactNode } from 'react'
import { FieldContext } from './fieldContext'
import { nameOf, type Named } from './naming'
import { RadioGroup, RadioGroupItem } from './primitives/radio-group'
import { digitKey } from '@/shared/lib/digitKeys'

export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
  field,
  style,
  caption,
  fit,
}: Named & {
  options: readonly (readonly [T, ReactNode, ReactNode?, ('warning' | 'danger' | undefined)?])[]
  value: T | ''
  onChange: (v: T) => void
  style?: CSSProperties
  caption?: ReactNode
  fit?: boolean
}) {
  const group = (
    <RadioGroup
      value={value}
      onValueChange={(v) => onChange(v as T)}
      onKeyDown={(e) => {
        const hit = e.ctrlKey || e.metaKey || e.altKey ? null : digitKey(e.key, options.map(([v]) => v))
        if (!hit) return
        e.preventDefault()
        onChange(hit)
        e.currentTarget.querySelector<HTMLElement>(`[role="radio"][value="${hit}"]`)?.focus()
      }}
      {...nameOf({ label, field }, use(FieldContext))}
      style={style}
      {...(fit ? { className: 'tf-segmented--fit' } : {})}
    >
      {options.map(([v, text, count, tone]) => (
        <RadioGroupItem key={v} value={v} data-tone={count == null ? tone : undefined}>
          {text}
          {count == null ? null : <b data-tone={tone}>{count}</b>}
        </RadioGroupItem>
      ))}
    </RadioGroup>
  )
  return caption === undefined ? (
    group
  ) : (
    <span className="tf-seg-row">
      {group}
      <span className="tf-seg-row__caption" aria-live="polite">
        {caption}
      </span>
    </span>
  )
}
