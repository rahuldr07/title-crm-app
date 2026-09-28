import type { ComponentProps, ReactNode } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Button } from './primitives/button'
import { Tip } from './Tip'

type BtnVariant = 'primary' | 'ghost' | 'danger'

export function Btn({
  variant = 'primary',
  submit,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> & {
  variant?: BtnVariant
  small?: boolean
  submit?: boolean
}) {
  return <Button type={submit ? 'submit' : 'button'} variant={variant} {...rest} />
}

export type Spoken = { children: string | number | readonly (string | number)[]; label?: string } | { label: string; children?: ReactNode }

export type ButtonBase = Omit<ComponentProps<'button'>, 'type' | 'children' | 'aria-label'>

export const spoken = (label: string | undefined) => (label ? { 'aria-label': label } : {})

export function Press({ submit, label, ...rest }: ButtonBase & Spoken & { submit?: boolean }) {
  return <Button type={submit ? 'submit' : 'button'} {...spoken(label)} {...rest} />
}

export function IconButton({ label, ...rest }: Omit<ComponentProps<typeof Button>, 'aria-label'> & { label: string }) {
  return (
    <Tip text={label}>
      <Button aria-label={label} {...rest} />
    </Tip>
  )
}

export function LinkButton({ label, ...rest }: ButtonBase & Spoken) {
  return <Button variant="link" {...spoken(label)} {...rest} />
}

export function Pill({
  on,
  urgent,
  count,
  children,
  ...rest
}: Omit<ComponentProps<'button'>, 'aria-pressed'> & { on?: boolean; urgent?: boolean; count?: ReactNode }) {
  return (
    <Button variant={urgent ? 'urgent' : 'pill'} aria-pressed={on} {...rest}>
      {children}
      {count == null ? null : <span className="font-mono text-label opacity-75">{count}</span>}
    </Button>
  )
}

export function Parent({
  to,
  search,
  children,
}: {
  to: string
  search?: Record<string, string> | undefined
  children: ReactNode
}) {
  const navigate = useGo()
  return (
    <Button variant="eyebrow" onClick={() => navigate({ to, search })}>
      <i className="text-label not-italic leading-none">←</i>
      {children}
    </Button>
  )
}
