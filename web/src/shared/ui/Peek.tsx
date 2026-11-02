import type { ReactNode } from 'react'
import { IconButton } from './Button'
import { Glyph } from './IntentIcon'
import { Sheet, SheetContent } from './primitives/sheet'

export function Peek({
  title,
  eyebrow,
  sub,
  children,
  actions,
  open,
  onOpenChange,
}: {
  title: string
  eyebrow: string
  sub?: string
  children: ReactNode
  actions?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" title={title}>
        <div className="tf-sheet__header">
          <span className="tf-sheet__eyebrow">{eyebrow}</span>
          <h3 className="tf-sheet__title" aria-hidden>
            {title}
          </h3>
          {sub ? <span className="tf-sheet__sub">{sub}</span> : null}
          <IconButton className="tf-sheet__close" size="icon" label="Close" onClick={() => onOpenChange(false)}>
            <Glyph>
              <path d="m4 4 8 8M12 4l-8 8" />
            </Glyph>
          </IconButton>
        </div>
        <div className="tf-sheet__body">{children}</div>
        {actions ? <div className="tf-sheet__footer">{actions}</div> : null}
      </SheetContent>
    </Sheet>
  )
}
