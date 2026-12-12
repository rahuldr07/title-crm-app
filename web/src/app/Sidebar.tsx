import { useEffect, useRef, useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { menuFor, whoOf } from '@/domain/auth/menu'
import { initials } from '@/shared/lib/format'
import { useWorkspaces } from '@/domain/company/company'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { IconButton, Press } from '@/shared/ui/Button'
import { Anchor } from '@/shared/ui/Anchor'
import { SIDENAV_ID, type Drawer } from './drawer'
import { badgeSays, navBadge } from './badges'
import { useNavCounts } from './useNavCounts'
import { shiftOf } from '@/domain/attendance/workingDay'
import { Note } from '@/shared/ui/Layout'
import { Icon, RouteIcon } from './navIcons'
import { useVariant } from '@/shared/lib/appearance'

const NAV_KEY = 'titlecrm.nav'

const stored = () => {
  try {
    return localStorage.getItem(NAV_KEY)
  } catch {
    return null
  }
}

export function Sidebar({
  current,
  drawer,
  onClose,
  skip = [],
}: {
  current: string
  drawer: Drawer
  onClose: () => void
  skip?: readonly string[]
}) {
  const { me, tenant, switchTenant, setNavOpen, memberships, identity } = useSession()
  const seeded = useWorkspaces()
  const counts = useNavCounts()
  const { openModal, closeModal } = useUi()
  const navigate = useGo()
  const reference = useVariant() === 'reference'

  const menu = menuFor(whoOf(me))
  const rest = menu.map((g) => ({ ...g, t: g.t.filter((t) => !skip.includes(t.to)) })).filter((g) => g.t.length)
  const groups = rest.length ? rest : menu
  const shift = me.shift ? shiftOf(me) : null
  const nav = useRef<HTMLElement>(null)
  const [mini, setMini] = useState(() => stored() === 'mini')
  const small = mini && !drawer.offCanvas
  useEffect(() => {
    if (!small) return
    document.documentElement.dataset.nav = 'mini'
    return () => {
      delete document.documentElement.dataset.nav
    }
  }, [small])
  const toggle = () => {
    setMini(!mini)
    try {
      localStorage.setItem(NAV_KEY, mini ? '' : 'mini')
    } catch {
      return
    }
  }

  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [current, drawer.open])

  const go = (to: string) => {
    setNavOpen(false)
    navigate({ to })
  }

  const workspaces = identity
    ? [{ id: tenant.id, name: tenant.name, plan: tenant.plan }]
    : memberships.length
    ? memberships.map((m) => ({ id: m.id, name: m.name, plan: m.plan }))
    : seeded.map((t) => ({ id: t.id, name: t.name, plan: t.plan }))

  const openTenantPicker = () =>
    openModal({
      title: 'Switch company',
      body: (
        <>
          <Note bottom={14}>
            Each company is a separate workspace. Staff, orders, clients, counties and quality data are
            private to it: nothing is shared between companies.
          </Note>
          <List>
            {workspaces.map((t) =>
              t.id === 'new' ? (
                <ListItem
                  key={t.id}
                  icon={
                    <span className="tf-avatar tf-avatar--sm">
                      <Icon name="plus" />
                    </span>
                  }
                  title="Add a company"
                  detail="A new workspace is set up by a Title CRM operator, not from here"
                />
              ) : (
                <ListItem
                  key={t.id}
                  icon={<span className="tf-avatar tf-avatar--brand tf-avatar--sm">{initials(t.name)}</span>}
                  title={t.name}
                  detail={t.plan}
                  right={t.id === tenant.id ? <Chip kind="b">Current</Chip> : null}
                  onClick={() => {
                    switchTenant(t.id)
                    closeModal()
                    go('/')
                  }}
                />
              ),
            )}
          </List>
        </>
      ),
    })

  return (
    <aside className={`tf-sidebar ${drawer.offCanvas ? 'tf-sidebar--drawer' : 'tf-sidebar--rail'}`} id={SIDENAV_ID}>
      <div className="tf-sidebar__top">
        {drawer.offCanvas ? null : (
          <IconButton size="icon" label={small ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!small} aria-controls={SIDENAV_ID} onClick={toggle}>
            <Icon name="menu" />
          </IconButton>
        )}
        <div className="tf-sidebar__brand">
          <span className="tf-sidebar__logo" aria-hidden>
            T
          </span>
          {reference ? (
            <span>
              Title <b>CRM</b>
            </span>
          ) : (
            'Title CRM'
          )}
        </div>
        {drawer.open ? (
          <IconButton size="icon" label="Close navigation" onClick={onClose}>
            <Icon name="x" />
          </IconButton>
        ) : null}
      </div>

      <Press className="tf-sidebar__ws" label={`${tenant.name}, ${tenant.plan}. Switch company`} data-tip={small ? `${tenant.name}. Switch company` : undefined} data-tip-side="right" onClick={openTenantPicker}>
        <span className="tf-avatar tf-avatar--brand tf-avatar--sm">{initials(tenant.name)}</span>
        <span>
          <b>{tenant.name}</b>
          {tenant.plan}
        </span>
        <Icon name="down" />
      </Press>

      <nav ref={nav} className="tf-sidebar__nav" aria-label="Main navigation">
        {groups.map((g, i) => (
          <div key={g.t[0]?.to} className={g.l || !i ? undefined : 'pt-3'}>
            {g.l ? <div className="tf-sidebar__group">{g.l}</div> : null}
            {g.t.map(({ label, to }) => {
              const n = navBadge(to, counts)
              return (
                <Anchor
                  key={to}
                  href={to}
                  className="tf-nav-item"
                  data-tip={small ? label : undefined}
                  data-tip-side="right"
                  aria-current={to === current ? 'page' : undefined}
                  go={() => go(to)}
                >
                  <RouteIcon to={to} />
                  <span>{label}</span>
                  {n ? (
                    <>
                      <span className="tf-nav-item__badge" aria-hidden="true">
                        {n}
                      </span>
                      <span className="tf-sr-only">, {badgeSays(to, n)}</span>
                    </>
                  ) : null}
                </Anchor>
              )
            })}
          </div>
        ))}
      </nav>

      {shift ? (
        <p className="tf-sidebar__foot">
          {shift.n} · {shift.from} – {shift.to} IST
        </p>
      ) : null}
    </aside>
  )
}
