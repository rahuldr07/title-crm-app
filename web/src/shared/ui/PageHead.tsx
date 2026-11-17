import { CopyButton } from './CopyButton'
import type { ReactNode } from 'react'
import { Parent } from './Button'
import { useTitlePart } from '@/shared/hooks/useTitlePart'

export function PageHead({
  eyebrow,
  title,
  sub,
  actions,
  parent,
  copy,
  band,
  aside,
  figures,
  tabs,
}: {
  eyebrow?: string
  title: string
  sub?: ReactNode
  actions?: ReactNode
  parent?: { to: string; label: string; search?: Record<string, string> }
  copy?: string
  band?: boolean
  aside?: ReactNode
  figures?: ReactNode
  tabs?: ReactNode
}) {
  useTitlePart('page', title)
  const Root = band ? 'header' : 'div'
  return (
    <Root className={band ? (tabs ? 'tf-pagehead tf-pagehead--band tf-pagehead--tabs' : 'tf-pagehead tf-pagehead--band') : 'tf-pagehead'}>
      <div className="tf-pagehead__main">
        {parent ? (
          <Parent to={parent.to} search={parent.search} className={band ? 'not-in-data-[look=classic]:text-(--hero-mark) not-in-data-[look=classic]:hover:text-(--hero-foreground)' : undefined}>
            {parent.label}
          </Parent>
        ) : null}
        {eyebrow ? <span className="tf-eyebrow">{eyebrow}</span> : null}
        {copy ? (
          <div className="flex items-center gap-1.5">
            <h1 className="tf-page-title">{title}</h1>
            <CopyButton value={title} what={copy} />
          </div>
        ) : (
          <h1 className="tf-page-title">{title}</h1>
        )}
        {sub ? <p className="tf-pagehead__sub">{sub}</p> : null}
      </div>
      {aside ? (
        <div className="tf-pagehead__side">
          {actions ? <div className="tf-pagehead__actions">{actions}</div> : null}
          <div className="tf-pagehead__aside">{aside}</div>
        </div>
      ) : actions ? (
        <div className="tf-pagehead__actions">{actions}</div>
      ) : null}
      {figures ? <div className="tf-pagehead__figures">{figures}</div> : null}
      {tabs ? <div className="tf-pagehead__tabs">{tabs}</div> : null}
    </Root>
  )
}

export function SectionHead({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 className="tf-heading mt-6 mb-3" id={id}>
      {children}
    </h2>
  )
}

export function SecHead({ sub, actions }: { sub: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 pb-4">
      <div className="max-w-[70ch] text-13">{sub}</div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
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
    <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5">
      <div>
        <h2 className="m-0 text-lg">{title}</h2>
        {sub ? <div className="mt-1 text-13">{sub}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}
