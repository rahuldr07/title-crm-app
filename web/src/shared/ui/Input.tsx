import type { ComponentProps, ReactNode } from 'react'
import type { ControllerRenderProps } from 'react-hook-form'
import { cn } from '@/shared/lib/cn'
import { monoFace, useBound, useName, type Own } from './binding'
import type { Named } from './naming'
import { Input as InputBox } from './primitives/input'

type TextType = 'text' | 'email' | 'password' | 'search' | 'number' | 'tel' | 'range' | 'date' | 'time'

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

export const wired = (c: ControllerRenderProps | undefined) =>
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
