import { lazy, Suspense, useId, type ComponentProps, type ReactNode } from 'react'
import type { ControllerRenderProps } from 'react-hook-form'
import { cn } from '@/shared/lib/cn'
import type { ComboboxProps } from './Combobox'
import { monoFace, useBound, useName, type Own } from './binding'
import type { Named } from './naming'
import { Input as InputBox } from './primitives/input'
import { Chevron, Select as SelectRoot, SelectContent, SelectItem, SelectTrigger } from './primitives/select'
import { Textarea as TextareaBox } from './primitives/textarea'
import { Why } from './Why'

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

const wired = (c: ControllerRenderProps | undefined) =>
  c ? { value: String(c.value ?? ''), onChange: c.onChange, onBlur: c.onBlur, ref: c.ref } : {}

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
    const { style, ...inner } = rest
    return (
      <div className={cn('tf-input-group', className)} style={style}>
        {prefix ? <span className="tf-input-group__addon">{prefix}</span> : null}
        <input className={mono ? monoFace : undefined} {...inner} {...bound} {...name} />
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
    why?: string | undefined
    className?: string
  }

const SHORT = 7

const Combobox = lazy(() => import('./Combobox').then((m) => ({ default: m.Combobox }))) as <T extends string>(
  props: ComboboxProps<T>,
) => ReactNode

export function Select<T extends string>(props: SelectProps<T>) {
  const bound = useBound(props.field, props)
  const current: unknown = bound ? bound.value : props.value
  const plain = props.options.every(([, l]) => typeof l === 'string')
  if (props.options.length > SHORT && plain) return (
      <Suspense
        fallback={
          <span className={cn('tf-trigger', props.className)} style={props.style} aria-hidden>
            <span className="tf-trigger__value">{props.options.find(([v]) => v === current)?.[1]}</span>
            <Chevron className="tf-trigger__chev" />
          </span>
        }
      >
        <Combobox {...(props as SelectProps<T> & { options: readonly (readonly [T, string])[] })} />
      </Suspense>
    )
  return <ShortSelect {...props} />
}

function ShortSelect<T extends string>({
  label,
  field,
  value,
  onChange,
  options,
  mono,
  why,
  className,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  ...rest
}: SelectProps<T>) {
  const name = useName({ label, field }, id, describedBy, invalid)
  const bound = useBound(field, { value, onChange })
  const auto = useId()
  const said = rest.disabled && why ? `${auto}-why` : undefined
  const current: unknown = bound ? bound.value : value
  const at = Math.max(0, options.findIndex(([v]) => v === current))
  return (
    <>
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
          {...(said ? { 'aria-describedby': said } : {})}
        >
          <span className="tf-trigger__value grid">
            {options.map(([v, l], i) => (
              <span key={v} className={cn('col-start-1 row-start-1 overflow-hidden text-ellipsis', i !== at && 'invisible')}>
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
      {said ? <Why id={said}>{why}</Why> : null}
    </>
  )
}

type CheckProps = Own<ComponentProps<'input'>> & Named & { className?: string }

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

export function Switch({
  label,
  field,
  checked,
  onChange,
  disabled,
  describedBy,
}: Named & { checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; describedBy?: string | undefined }) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="tf-switch"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      {...useName({ label, field }, undefined, describedBy)}
    />
  )
}

type RadioProps = CheckProps & { card?: { title: string; detail?: ReactNode } }

export function Radio({ label, field, className, id, card, 'aria-describedby': describedBy, 'aria-invalid': invalid, ...rest }: RadioProps) {
  const name = useName({ label, field }, id, describedBy, invalid)
  if (!card) return <input type="radio" className={cn('tf-radio', className)} {...rest} {...name} />
  return (
    <label className={cn('tf-choice tf-choice--card', className)}>
      <input type="radio" className="tf-choice__input" {...rest} {...name} aria-label={undefined} aria-labelledby={undefined} />
      <span className="tf-choice__title">{card.title}</span>
      {card.detail ? <span className="tf-choice__detail">{card.detail}</span> : null}
    </label>
  )
}
