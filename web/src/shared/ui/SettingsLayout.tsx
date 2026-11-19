import { Fragment, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { Pill } from './Button'

export interface SettingsGroup { label: string; items: readonly { id: string; label: string }[] }

export function SettingsLayout({ groups, current, onPick, children }: { groups: readonly SettingsGroup[]; current: string; onPick: (id: string) => void; children: ReactNode }) {
  const uid = useId()
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const pill = strip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (strip.current && pill) strip.current.scrollLeft = pill.offsetLeft - 16
  }, [current])
  return (
    <div className="tf-set">
      <nav className="tf-set__nav" aria-label="Settings sections">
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
              <Pill key={it.id} on={it.id === current} onClick={() => onPick(it.id)}>
                {it.label}
              </Pill>
            )),
          )}
        </div>
      </nav>
      <div className="tf-set__body">{children}</div>
    </div>
  )
}

export function SettingsSection({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="tf-set__section">
      <div className="tf-set__head">
        <div>
          <h3 className="tf-heading">{title}</h3>
          {sub ? <p>{sub}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  )
}
