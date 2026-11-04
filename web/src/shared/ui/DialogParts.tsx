import type { ReactNode } from 'react'
import { IconButton } from './Button'
import { Glyph, IntentIcon } from './IntentIcon'
import { blockedBy } from '@/shared/lib/buttonProps'
import { DialogTitle } from './primitives/dialog'

export function CloseX({ onClick, busy, className = 'tf-dialog__close' }: { onClick: () => void; busy?: boolean | undefined; className?: string }) {
  return (
    <IconButton className={className} size="icon" label="Close" onClick={onClick} {...blockedBy(busy && 'Wait for this to finish.')}>
      <Glyph>
        <path d="m4 4 8 8M12 4l-8 8" />
      </Glyph>
    </IconButton>
  )
}

export function DialogTop({
  intent,
  title,
  description,
  describedBy,
  onClose,
  busy,
}: {
  intent?: 'check' | 'override' | 'loss' | undefined
  title: ReactNode
  description?: ReactNode
  describedBy?: string | undefined
  onClose: () => void
  busy?: boolean | undefined
}) {
  return (
    <div className="tf-dialog__top">
      <CloseX onClick={onClose} busy={busy} />
      <div className={intent ? 'tf-dialog__head' : 'grid gap-1.5'}>
        {intent ? <IntentIcon intent={intent} /> : null}
        <DialogTitle>{title}</DialogTitle>
        {description ? (
          <div className="tf-dialog__description" id={describedBy}>
            {description}
          </div>
        ) : null}
      </div>
    </div>
  )
}
