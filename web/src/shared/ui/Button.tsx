import { useId, type ComponentProps, type ReactNode } from 'react'
import { PauseMark } from './IntentIcon'
import { useGo } from '@/shared/hooks/useGo'
import { disabledWithWhy, type Gate } from '@/shared/lib/buttonProps'
import { Button } from './primitives/button'
import { Tip } from './Tip'
import { Why } from './Why'
import { useModalHold } from './UiProvider'

function useGate(disabled: boolean | undefined, why: string | undefined) {
  const id = useId()
  return {
    attrs: disabledWithWhy(disabled, why, id),
    note: disabled && why ? <Why id={`${id}-why`}>{why}</Why> : null,
  }
}

const WAIT = { 'aria-disabled': true, onClick: (e: { preventDefault: () => void }) => e.preventDefault() } as const

type BtnVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'danger' | 'hero' | 'inverse'

const QUIET = /^(cancel|close|back|not now|keep|no\b|discard|clear|undo)/i

const textOf = (n: ReactNode): string => (typeof n == 'string' ? n : Array.isArray(n) ? n.map(textOf).join('') : '')

const loud = (variant: BtnVariant, children: ReactNode): BtnVariant => (variant === 'outline' && !QUIET.test(textOf(children)) ? 'primary' : variant)

export function Btn({
  variant = 'primary',
  size,
  submit,
  disabled,
  why,
  ...rest
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'disabled'> &
  Gate & {
    variant?: BtnVariant
    size?: 'sm' | 'md' | 'lg' | undefined
    busy?: boolean
    submit?: boolean
  }) {
  const gate = useGate(disabled, why)
  const waiting = useModalHold(rest.busy)
  return (
    <>
      <Button type={submit ? 'submit' : 'button'} variant={loud(variant, rest.children)} size={size} {...gate.attrs} {...rest} {...(waiting ? WAIT : {})} />
      {gate.note}
    </>
  )
}

export type Spoken = { children: string | number | readonly (string | number)[]; label?: string } | { label: string; children?: ReactNode }

export type ButtonBase = Omit<ComponentProps<'button'>, 'type' | 'children' | 'aria-label' | 'disabled'> & Gate & { busy?: boolean }

export const spoken = (label: string | undefined) => (label ? { 'aria-label': label } : {})

export function Press({ submit, label, disabled, why, ...rest }: ButtonBase & Spoken & { submit?: boolean }) {
  const gate = useGate(disabled, why)
  const waiting = useModalHold(rest.busy)
  return (
    <>
      <Button type={submit ? 'submit' : 'button'} {...spoken(label)} {...gate.attrs} {...rest} {...(waiting ? WAIT : {})} />
      {gate.note}
    </>
  )
}

export function IconButton({
  label,
  disabled,
  why,
  ...rest
}: Omit<ComponentProps<typeof Button>, 'aria-label' | 'disabled'> & Gate & { label: string }) {
  const gate = useGate(disabled, why)
  return (
    <>
      <Tip text={label}>
        <Button aria-label={label} variant="ghost" {...gate.attrs} {...rest} />
      </Tip>
      {gate.note}
    </>
  )
}

export function LinkButton({ label, disabled, why, ...rest }: ButtonBase & Spoken) {
  const gate = useGate(disabled, why)
  return (
    <>
      <Button variant="link" {...spoken(label)} {...gate.attrs} {...rest} />
      {gate.note}
    </>
  )
}

export function Pill({
  on,
  urgent,
  tone,
  count,
  children,
  disabled,
  why,
  ...rest
}: Omit<ComponentProps<'button'>, 'aria-pressed' | 'disabled'> & Gate & { on?: boolean; urgent?: boolean; tone?: 'waiting' | undefined; count?: ReactNode }) {
  const gate = useGate(disabled, why)
  return (
    <>
      <Button variant={urgent ? 'urgent' : (tone ?? 'pill')} aria-pressed={on} {...gate.attrs} {...rest}>
        {tone === 'waiting' ? (
          <PauseMark />
        ) : null}
        {children}
        {count == null ? null : <span className="font-mono text-13">{count}</span>}
      </Button>
      {gate.note}
    </>
  )
}

export function Parent({
  to,
  search,
  children,
  className,
}: {
  to: string
  search?: Record<string, string> | undefined
  children: ReactNode
  className?: string | undefined
}) {
  const navigate = useGo()
  return (
    <Button variant="eyebrow" className={className} onClick={() => navigate({ to, search })}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M10 3 5 8l5 5" />
      </svg>
      {children}
    </Button>
  )
}
