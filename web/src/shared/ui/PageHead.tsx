import type { ReactNode } from 'react'
import { Parent } from './Button'
import { useTitlePart } from '@/shared/hooks/useTitlePart'

export function PageHead({
  eyebrow,
  title,
  sub,
  actions,
  parent,
}: {
  eyebrow?: string
  title: string
  sub?: ReactNode
  actions?: ReactNode
  parent?: { to: string; label: string; search?: Record<string, string> }
}) {
  useTitlePart('page', title)
  return (
    <div className="tf-pagehead">
      <div className="tf-pagehead__main">
        {parent ? (
          <Parent to={parent.to} search={parent.search}>
            {parent.label}
          </Parent>
        ) : null}
        {eyebrow ? <span className="tf-eyebrow">{eyebrow}</span> : null}
        <h1 className="tf-page-title">{title}</h1>
        {sub ? <p className="tf-pagehead__sub">{sub}</p> : null}
      </div>
      {actions ? <div className="tf-pagehead__actions">{actions}</div> : null}
    </div>
  )
}

export function SectionHead({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 className="sec" id={id}>
      {children}
    </h2>
  )
}

export function SecHead({ sub, actions }: { sub: ReactNode; actions?: ReactNode }) {
  return (
    <div className="ch" style={{ border: 'none', padding: '2px 0 15px', alignItems: 'flex-start' }}>
      <div className="gr" style={{ fontSize: 'var(--t-small)', maxWidth: '70ch' }}>
        {sub}
      </div>
      {actions ? <div className="r">{actions}</div> : null}
    </div>
  )
}

export function EmbedHead({
  title,
  sub,
  actions,
}: {
  title: string
  sub?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="ch" style={{ border: 'none', padding: '2px 0 14px' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 'var(--t-h3)' }}>{title}</h2>
        {sub ? (
          <div className="gr" style={{ fontSize: 'var(--t-small)', marginTop: 3 }}>
            {sub}
          </div>
        ) : null}
      </div>
      {actions ? <div className="r">{actions}</div> : null}
    </div>
  )
}
