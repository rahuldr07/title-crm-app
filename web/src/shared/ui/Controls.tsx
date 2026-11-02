import { use, type ComponentProps, type ReactNode } from 'react'
import type { ControllerRenderProps } from 'react-hook-form'
import { cn } from '@/shared/lib/cn'
import { FieldContext } from './fieldContext'
import { nameOf, type Named } from './naming'
import { Input as InputBox } from './primitives/input'
import { Select as SelectRoot, SelectContent, SelectItem, SelectTrigger } from './primitives/select'
import { Textarea as TextareaBox } from './primitives/textarea'

type Own<P> = Omit<P, 'aria-label' | 'aria-labelledby' | 'aria-invalid' | 'className' | 'type' | 'prefix'> & { 'aria-invalid'?: boolean }

type TextType = 'text' | 'email' | 'password' | 'search' | 'number' | 'tel' | 'color' | 'range' | 'date' | 'time'

export type InputProps = Own<ComponentProps<'input'>> &
  Named & {
    type?: TextType
    mono?: boolean
    bare?: boolean
    zone?: 'ET' | 'IST'
    prefix?: ReactNode
    suffix?: ReactNode
    className?: string
  }

const ZONES = { ET: 'Eastern Time', IST: 'India Standard Time' }

export function useName(
  named: { label?: string | undefined; field?: boolean | undefined },
  id?: string,
  describedBy?: string,
  invalid?: boolean,
) {
  return nameOf(named, use(FieldContext), { id, describedBy, invalid })
}

export function useBound(field: boolean | undefined, own: { value?: unknown; onChange?: unknown }) {
  const control = use(FieldContext)?.control
  return field && control && own.value === undefined && own.onChange === undefined ? control : undefined
}

const wired = (c: ControllerRenderProps | undefined) =>
  c ? { value: String(c.value ?? ''), onChange: c.onChange, onBlur: c.onBlur, ref: c.ref } : {}

export const monoFace = 'font-mono tabular-nums'

export function Input({
  label,
  field,
  mono,
  bare,
  zone,
  prefix,
  suffix,
  className,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: InputProps) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = wired(useBound(field, rest))
  if (zone || prefix || suffix) {
    return (
      <div className={cn('tf-input-group', className)}>
        {prefix ? <span className="tf-input-group__addon">{prefix}</span> : null}
        <input className={mono ? monoFace : undefined} {...rest} {...bound} {...name} />
        {suffix ? <span className="tf-input-group__addon">{suffix}</span> : null}
        {zone ? (
          <abbr className="tf-zone" title={ZONES[zone]}>
            {zone}
          </abbr>
        ) : null}
      </div>
    )
  }
  const look = cn(mono && monoFace, className) || undefined
  return bare ? <input className={look} {...rest} {...bound} {...name} /> : <InputBox className={look} {...rest} {...bound} {...name} />
}

export type TextareaProps = Own<ComponentProps<'textarea'>> & Named & { className?: string }

export function Textarea({ label, field, className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: TextareaProps) {
  const name = useName({ label, field }, id, describedBy, invalid)
  return <TextareaBox className={className} {...rest} {...wired(useBound(field, rest))} {...name} />
}

type Option<T extends string> = readonly [T, ReactNode]

export type SelectProps<T extends string> = Own<Omit<ComponentProps<'button'>, 'value' | 'onChange' | 'children'>> &
  Named & {
    value?: T
    onChange?: (value: T) => void
    options: readonly Option<T>[]
    mono?: boolean
    className?: string
  }

export function Select<T extends string>({
  label,
  field,
  value,
  onChange,
  options,
  mono,
  className,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: SelectProps<T>) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = useBound(field, { value, onChange })
  const current: unknown = bound ? bound.value : value
  const at = Math.max(0, options.findIndex(([v]) => v === current))
  return (
    <SelectRoot
      value={String(at)}
      onValueChange={(i) => {
        const picked = options[Number(i)]
        if (picked) (bound?.onChange ?? onChange)?.(picked[0])
      }}
    >
      <SelectTrigger
        className={cn(mono && monoFace, className)}
        {...rest}
        {...(bound ? { onBlur: bound.onBlur, ref: bound.ref } : {})}
        {...name}
      >
        <span className="grid min-w-0 flex-1">
          {options.map(([v, l], i) => (
            <span key={v} className={cn('col-start-1 row-start-1 overflow-hidden whitespace-nowrap', i !== at && 'invisible')}>
              {l}
            </span>
          ))}
        </span>
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, l], i) => (
          <SelectItem key={v} value={String(i)}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </SelectRoot>
  )
}

export type CheckProps = Own<ComponentProps<'input'>> & Named & { className?: string }

type CheckboxProps = Own<Omit<ComponentProps<'input'>, 'checked' | 'onChange'>> &
  Named & {
    checked?: boolean
    onChange?: (e: { target: { checked: boolean } }) => void
    className?: string
  }

export function Checkbox({ label, field, checked, onChange, className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: CheckboxProps) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = useBound(field, { value: checked, onChange })
  const own = bound ? { checked: bound.value === true, onBlur: bound.onBlur, ref: bound.ref } : checked === undefined ? {} : { checked }
  return (
    <input
      type="checkbox"
      className={cn('tf-check', className)}
      {...own}
      onChange={(e) => (bound ? bound.onChange(e.target.checked) : onChange?.({ target: { checked: e.target.checked } }))}
      {...rest}
      {...name}
    />
  )
}

export function Switch({ label, field, checked, onChange }: Named & { checked: boolean; onChange: (on: boolean) => void }) {
  return <input type="checkbox" role="switch" className="tf-switch" checked={checked} onChange={(e) => onChange(e.target.checked)} {...useName({ label, field })} />
}

export function Radio({ label, field, className, id, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: CheckProps) {
  const name = useName({ label, field }, id, describedBy, invalid)
  return <input type="radio" className={cn('tf-radio', className)} {...rest} {...name} />
}
