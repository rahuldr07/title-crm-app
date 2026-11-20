import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { CardLevel } from './Card'
import { Input } from './Input'

export interface SettingsItem { id: string; label: string; icon?: ReactNode; sub?: string }
export interface SettingsGroup { label: string; items: readonly SettingsItem[] }

type Find = (query: string) => readonly string[]

function SettingsNav({ groups, current, onPick, find, full }: { groups: readonly SettingsGroup[]; current?: string; onPick: (id: string) => void; find?: Find; full?: boolean }) {
  const uid = useId()
  const box = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  useShortcuts(useMemo(() => (find ? { '/': () => box.current?.focus() } : {}), [find]))
  const hits = query.trim() && find ? find(query) : undefined
  const shown = hits ? groups.map((g) => ({ ...g, items: g.items.filter((it) => hits.includes(it.id)) })).filter((g) => g.items.length) : groups
  return (
    <>
      {find ? (
        <Input
          type="search"
          label="Find a setting"
          placeholder="Find a setting"
          value={query}
          ref={box}
          prefix={
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" />
              <path d="m10.5 10.5 3 3" />
            </svg>
          }
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            const first = hits?.[0]
            if (e.key === 'Enter' && first) {
              e.preventDefault()
              setQuery('')
              onPick(first)
            }
          }}
        />
      ) : null}
      <div className="tf-set__list" data-full={full ? '' : undefined}>
        {shown.map((g, i) => (
          <Fragment key={g.label}>
            <p className="tf-set__group" id={`${uid}${i}`}>
              {g.label}
            </p>
            <ul aria-labelledby={`${uid}${i}`}>
              {g.items.map((it) => (
                <li key={it.id}>
                  <button type="button" aria-current={it.id === current ? 'true' : undefined} onClick={() => onPick(it.id)}>
                    {it.icon ? <span className="tf-set__icon">{it.icon}</span> : null}
                    <span className="tf-set__name">
                      {it.label}
                      {full && it.sub ? <small>{it.sub}</small> : null}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
        {hits && !shown.length ? <p className="tf-set__none" role="status">{`No setting matches “${query.trim()}”.`}</p> : null}
      </div>
    </>
  )
}

export function SettingsLayout({ groups, current, onPick, find, back, children }: { groups: readonly SettingsGroup[]; current: string; onPick: (id: string) => void; find?: Find; back?: ReactNode; children: ReactNode }) {
  const nav = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = nav.current
    const at = el?.querySelector<HTMLElement>('[aria-current="true"]')
    if (!el || !at || el.scrollHeight <= el.clientHeight) return
    const top = at.offsetTop - el.offsetTop
    if (top < el.scrollTop || top + at.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTop = top - el.clientHeight / 2
  }, [current])
  return (
    <div className="tf-set">
      <nav ref={nav} className="tf-set__nav" aria-label="Settings sections">
        <SettingsNav groups={groups} current={current} onPick={onPick} {...(find ? { find } : {})} />
      </nav>
      <div className="tf-set__body">
        {back ? <div className="tf-set__back">{back}</div> : null}
        {children}
      </div>
    </div>
  )
}

export function SettingsIndex({ groups, onPick, find }: { groups: readonly SettingsGroup[]; onPick: (id: string) => void; find?: Find }) {
  return (
    <nav className="tf-set__index" aria-label="Settings sections">
      <SettingsNav full groups={groups} onPick={onPick} {...(find ? { find } : {})} />
    </nav>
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
