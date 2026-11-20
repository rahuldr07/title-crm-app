import { use, useId, useState, type ComponentProps } from 'react'
import { IconButton } from './Button'
import { FieldContext } from './fieldContext'
import { Input } from './Input'
import type { Own } from './binding'
import type { Named } from './naming'
import { cn } from '@/shared/lib/cn'

const glyph = { width: 22, height: 22, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const

export function PasswordInput({ className, ...props }: Own<ComponentProps<'input'>> & Named & { className?: string }) {
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const capsId = useId()
  const own = props['aria-describedby'] ?? use(FieldContext)?.describedBy
  const described = [own, caps ? capsId : null].filter(Boolean).join(' ') || undefined
  return (
    <div
      onKeyDown={(event) => setCaps(event.getModifierState('CapsLock'))}
      onKeyUp={(event) => setCaps(event.getModifierState('CapsLock'))}
      onBlur={() => setCaps(false)}
    >
      <div className="si-inp">
        <svg {...glyph}>
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </svg>
        <Input className={cn('h-12.5 px-12 py-0 focus:border-primary', className)} type={shown ? 'text' : 'password'} autoComplete="current-password" {...props} aria-describedby={described} />
        <IconButton size="icon" className="absolute right-1.5" label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          <svg {...glyph}>
            <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
            <circle cx="12" cy="12" r="3" />
            {shown ? <path d="m4 4 16 16" /> : null}
          </svg>
        </IconButton>
      </div>
      <div role="status">
        {caps ? (
          <p className="si-msg si-msg--warn" id={capsId}>
            <svg {...glyph} width={18} height={18}>
              <path d="M12 4 4 12h4v6h8v-6h4Z" />
            </svg>
            Caps Lock is on.
          </p>
        ) : null}
      </div>
    </div>
  )
}
