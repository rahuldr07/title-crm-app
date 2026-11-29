import { Icon } from '@/shared/ui/Icon'
import { use, useId, useState, type ComponentProps } from 'react'
import { IconButton } from './Button'
import { FieldContext } from './fieldContext'
import { Input } from './Input'
import type { Own } from './binding'
import type { Named } from './naming'
import { cn } from '@/shared/lib/cn'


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
        <Icon name="lock" size={22} />
        <Input className={cn('h-12.5 px-12 py-0 focus:border-primary', className)} type={shown ? 'text' : 'password'} autoComplete="current-password" {...props} aria-describedby={described} />
        <IconButton size="icon" className="absolute right-1.5" label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} onClick={() => setShown((v) => !v)}>
          <Icon name={shown ? 'eyeoff' : 'eye'} size={22} />
        </IconButton>
      </div>
      <div role="status">
        {caps ? (
          <p className="si-msg si-msg--warn" id={capsId}>
            <Icon name="caps" size={18} />
            Caps Lock is on.
          </p>
        ) : null}
      </div>
    </div>
  )
}
