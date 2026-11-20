import { Fragment, useId, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react'
import { Button } from './primitives/button'
import { CardLevel } from './Card'

export interface SettingsGroup { label: string; items: readonly { id: string; label: string }[] }

export function SettingsLayout({ groups, current, onPick, children }: { groups: readonly SettingsGroup[]; current: string; onPick: (id: string) => void; children: ReactNode }) {
  const uid = useId()
  const strip = useRef<HTMLDivElement>(null)
  const nav = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const box = nav.current
    const at = box?.querySelector<HTMLElement>('.tf-set__list [aria-current="true"]')
    if (!box || !at) return
    const top = at.offsetTop - box.offsetTop
    if (top < box.scrollTop || top + at.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2
  }, [current])
  useLayoutEffect(() => {
    const el = strip.current
    if (!el) return
    const show = () => {
      const pill = el.querySelector<HTMLElement>('[aria-current="true"]')
      if (pill) el.scrollLeft = pill.offsetLeft - parseFloat(getComputedStyle(el).paddingLeft)
    }
    show()
    const seen = new ResizeObserver(show)
    seen.observe(el)
    for (const pill of el.children) seen.observe(pill)
    return () => seen.disconnect()
  }, [current])
  return (
    <div className="tf-set">
      <nav ref={nav} className="tf-set__nav" aria-label="Settings sections">
        <div className="tf-set__list">
          {groups.map((g, i) => (
            <Fragment key={i}>
              <p className="tf-menu__label" id={`${uid}${i}`}>
                {g.label}
              </p>
              <ul aria-labelledby={`${uid}${i}`}>
                {g.items.map((it) => (
                  <li key={it.id}>
                    <button type="button" aria-current={it.id === current ? 'true' : undefined} onClick={() => onPick(it.id)}>
                      {it.label}
                    </button>
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
        </div>
        <div className="tf-set__strip" ref={strip}>
          {groups.flatMap((g) =>
            g.items.map((it) => (
              <Button key={it.id} variant="pill" aria-current={it.id === current ? 'true' : undefined} onClick={() => onPick(it.id)}>
                {it.label}
              </Button>
            )),
          )}
        </div>
      </nav>
      <div className="tf-set__body">{children}</div>
    </div>
  )
}

export function SettingsHead({ title, sub, ref, page }: { title: string; sub?: ReactNode; ref?: Ref<HTMLHeadingElement>; page?: boolean }) {
  const H = page ? 'h1' : 'h2'
  return (
    <div className="tf-set__title">
      <H ref={ref} tabIndex={-1}>
        {title}
      </H>
      {sub ? <p>{sub}</p> : null}
    </div>
  )
}

export function SettingsSection({ title, sub, actions, id, children }: { title: string; sub?: ReactNode; actions?: ReactNode; id?: string; children?: ReactNode }) {
  return (
    <section className="tf-set__section" id={id} tabIndex={id ? -1 : undefined}>
      <div className="tf-set__head">
        <div>
          <h3 className="tf-heading">{title}</h3>
          {sub ? <p>{sub}</p> : null}
        </div>
        {actions ? <span className="flex flex-wrap items-center gap-2">{actions}</span> : null}
      </div>
      <CardLevel value="h4">{children}</CardLevel>
    </section>
  )
}
