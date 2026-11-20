import { createContext, use, useState, type CSSProperties, type ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'
import { sectionGap, spaced, type Space } from './style'

const Fold = createContext<{ open: boolean; toggle: () => void } | null>(null)

const CardLevel = createContext<'h2' | 'h3' | 'h4'>('h2')

export const SectionLevel = createContext<'h2' | 'h3'>('h3')

export function SectionTitle({ children }: { children: ReactNode }) {
  return use(SectionLevel) === 'h2' ? <h2 className="tf-heading">{children}</h2> : <h3 className="tf-heading">{children}</h3>
}

export function SectionBody({ children }: { children: ReactNode }) {
  return <CardLevel value={use(SectionLevel) === 'h2' ? 'h3' : 'h4'}>{children}</CardLevel>
}

export function Card({
  children,
  padded,
  outline,
  collapsible,
  defaultOpen = true,
  className,
  style,
  id,
  ...s
}: Space & {
  children: ReactNode
  padded?: boolean
  outline?: boolean
  collapsible?: boolean
  defaultOpen?: boolean
  className?: string
  style?: CSSProperties
  id?: string
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div id={id} data-folded={collapsible && !open ? '' : undefined} className={cn('tf-panel', padded && 'tf-panel--pad', outline && 'tf-panel--outline', className)} style={spaced(sectionGap(s), style)}>
      <Fold value={collapsible ? { open, toggle: () => setOpen(!open) } : null}>{children}</Fold>
    </div>
  )
}

export function CardHead({ title, eyebrow, actions }: { title: ReactNode; eyebrow?: ReactNode; actions?: ReactNode }) {
  const fold = use(Fold)
  const level = use(CardLevel)
  const name = fold ? (
    <button type="button" className="tf-panel__fold" aria-expanded={fold.open} onClick={fold.toggle}>
      {title}
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m4 6 4 4 4-4" />
      </svg>
    </button>
  ) : (
    title
  )
  const heading = fold || typeof title === 'string' ? (level === 'h4' ? <h4>{name}</h4> : level === 'h3' ? <h3>{name}</h3> : <h2>{name}</h2>) : name
  return (
    <div className="tf-panel__head">
      {eyebrow ? (
        <div className="grid gap-0.5">
          <span className="text-13 font-semibold">{eyebrow}</span>
          {heading}
        </div>
      ) : (
        heading
      )}
      {actions ? <div className="ml-auto flex items-center gap-2">{actions}</div> : null}
    </div>
  )
}

export function CardBody({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="tf-panel__body" style={style}>
      {children}
    </div>
  )
}

export function Label({ children, as: Tag = 'div' }: { children: ReactNode; as?: 'div' | 'h4' }) {
  return <Tag className="tf-heading mb-2.5">{children}</Tag>
}
