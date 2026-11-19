import { useRef, type ReactNode } from 'react'
import { CloseX } from './DialogParts'
import { Sheet, SheetContent } from './primitives/sheet'

interface Opener {
  el: HTMLElement | null
  label: string | null
  row: string | null
  near: string | null
}

const remember = (): Opener => {
  const el = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
  const row = el?.closest<HTMLElement>('[data-row-id]')
  const near = (row?.nextElementSibling ?? row?.previousElementSibling) as HTMLElement | null | undefined
  return { el, label: el?.getAttribute('aria-label') ?? el?.textContent?.trim() ?? null, row: row?.dataset.rowId ?? null, near: near?.dataset.rowId ?? null }
}

const find = ({ el, label, row, near }: Opener): HTMLElement | null => {
  if (el?.isConnected) return el
  const same = [...document.querySelectorAll<HTMLElement>('main button, main a, main [tabindex], header button')].find(
    (x) => label && (x.getAttribute('aria-label') ?? x.textContent?.trim()) === label,
  )
  const [inRow, beside] = [row, near].map((id) => (id ? document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(id)}"]`) : null))
  const back = inRow ?? beside
  const reach = back && back.tabIndex < 0 ? back.querySelector<HTMLElement>('button, a[href]') : back
  return same ?? reach ?? document.querySelector<HTMLElement>('main')
}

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
  eyebrow?: ReactNode
  sub?: string
  children: ReactNode
  actions?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const opener = useRef<Opener>({ el: null, label: null, row: null, near: null })
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        title={title}
        onOpenAutoFocus={(e) => {
          opener.current = remember()
          e.preventDefault()
          ;(e.currentTarget as HTMLElement | null)?.focus()
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault()
          const back = opener.current
          requestAnimationFrame(() => find(back)?.focus({ preventScroll: true }))
        }}
      >
        <div className="tf-sheet__header">
          {eyebrow ? <span className="tf-sheet__eyebrow">{eyebrow}</span> : null}
          <h3 className="tf-sheet__title" aria-hidden>
            {title}
          </h3>
          {sub ? <span className="tf-sheet__sub">{sub}</span> : null}
          <CloseX className="tf-sheet__close" onClick={() => onOpenChange(false)} />
        </div>
        <div className="tf-sheet__body">{children}</div>
        {actions ? <div className="tf-sheet__footer">{actions}</div> : null}
      </SheetContent>
    </Sheet>
  )
}
