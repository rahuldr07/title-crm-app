import { CopyButton } from './CopyButton'
import type { ReactNode } from 'react'
import { Btn, Parent } from './Button'
import { Glyph } from './IntentIcon'
import { RowActions, type RowAction } from './RowActions'
import { useTitlePart } from '@/shared/hooks/useTitlePart'
import { useVariant } from '@/shared/lib/appearance'

export function PageHead({
  eyebrow,
  greet,
  title,
  sub,
  actions,
  more,
  parent,
  copy,
  band,
  aside,
  figures,
  tabs,
}: {
  eyebrow?: string
  greet?: string
  title: string
  sub?: ReactNode
  actions?: ReactNode
  more?: RowAction[] | undefined
  parent?: { to: string; label: string; search?: Record<string, string> }
  copy?: string
  band?: boolean
  aside?: ReactNode
  figures?: ReactNode
  tabs?: ReactNode
}) {
  useTitlePart('page', title)
  const Root = band ? 'header' : 'div'
  const reference = useVariant() === 'reference'
  const exported = reference ? more?.find((a) => /^Export\b/.test(a.label) && !a.refused) : undefined
  const rest = exported ? more?.filter((a) => a !== exported) : more
  const acts =
    actions || more?.length ? (
      <div className="tf-pagehead__actions">
        {exported ? (
          <Btn variant="outline" title={exported.label} onClick={exported.onSelect}>
            <Glyph>
              <path d="M8 2.5v8m0 0 3-3m-3 3-3-3M3 13.5h10" />
            </Glyph>
            Export CSV
          </Btn>
        ) : null}
        {actions}
        {rest?.length ? <RowActions name={title} actions={rest} /> : null}
      </div>
    ) : null
  return (
    <Root className={band ? (tabs ? 'tf-pagehead tf-pagehead--band tf-pagehead--tabs' : 'tf-pagehead tf-pagehead--band') : 'tf-pagehead'}>
      <div className="tf-pagehead__main">
        {parent ? (
          <Parent to={parent.to} search={parent.search} className="max-[820px]:in-[main:has(>.tf-crumb)]:hidden">
            {parent.label}
          </Parent>
        ) : null}
        {greet ? <p className="tf-greet">{greet}</p> : null}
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
          {acts}
          <div className="tf-pagehead__aside">{aside}</div>
        </div>
      ) : (
        acts
      )}
      {figures ? <div className="tf-pagehead__figures">{figures}</div> : null}
      {tabs ? <div className="tf-pagehead__tabs">{tabs}</div> : null}
    </Root>
  )
}

export function SectionHead({ children, id, action }: { children: ReactNode; id?: string; action?: ReactNode }) {
  if (action) {
    return (
      <div className="mt-4 mb-1 flex min-h-11 flex-wrap items-center justify-between gap-x-3">
        <h2 className="tf-heading tf-heading--sec" id={id}>
          {children}
        </h2>
        {action}
      </div>
    )
  }
  return (
    <h2 className="tf-heading tf-heading--sec mt-(--stack) mb-3" id={id}>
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
