import { useEffect, useRef } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { visibleNav } from '@/domain/auth/permissions'
import { initials } from '@/shared/lib/format'
import { useExceptionCount, usePastDueCount } from '@/domain/orders/orderCounts'
import { useBrokenLinks } from '@/domain/counties/links'
import { followUpCount, useLeads } from '@/domain/leads/leads'
import { useLeadBook } from '@/domain/leads/leadBook'
import { useWorkspaces } from '@/domain/company/company'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { IconButton, Press } from '@/shared/ui/Button'
import { Anchor } from '@/shared/ui/Anchor'
import { SIDENAV_ID, withoutBar, type Drawer } from './drawer'
import { navBadge } from './badges'
import { useReportsBook } from '@/domain/reports/reportsBook'
import { navCountsFrom } from '@/domain/reports/reports.map'
import { Note } from '@/shared/ui/Layout'
import { Icon, RouteIcon } from './navIcons'
import { useDesk } from '@/domain/orders/useDesk'
import { teamCounts } from '@/domain/orders/desk'
import { wallNow } from '@/shared/lib/clock'

export function Sidebar({
  current,
  drawer,
  hide,
  onClose,
}: {
  current: string
  drawer: Drawer
  hide?: readonly string[] | undefined
  onClose: () => void
}) {
  const { account, me, tenant, switchTenant, roleLabel, setNavOpen, memberships, identity, can } = useSession()
  const seeded = useWorkspaces()
  const leads = useLeads()
  useLeadBook()
  const reports = useReportsBook()
  const seedCounts = { overdue: usePastDueCount(), followUps: followUpCount(leads), brokenLinks: useBrokenLinks().length, exceptions: useExceptionCount() }
  const desk = useDesk()
  const others = (desk.data?.people ?? []).filter((p) => p.account_id !== account?.account_id)
  const counts = { ...(reports.server ? navCountsFrom(reports.badges) : seedCounts), team: teamCounts(others, wallNow()).look }
  const { openModal, closeModal } = useUi()
  const navigate = useGo()

  const groups = withoutBar(visibleNav(me, others.length > 0), hide ?? [])
  const nav = useRef<HTMLElement>(null)

  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [current, drawer.open])

  const go = (route: string) => {
    setNavOpen(false)
    navigate({ to: `/${route}` })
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
                    go('dash')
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
        <div className="tf-sidebar__brand">
          <span className="tf-sidebar__logo" aria-hidden>
            T
          </span>
          Title CRM
        </div>
        {drawer.open ? (
          <IconButton size="icon" variant="inverse" label="Close navigation" onClick={onClose}>
            <Icon name="x" />
          </IconButton>
        ) : null}
      </div>

      <Press className="tf-sidebar__ws" label={`${tenant.name}, ${tenant.plan}. Switch company`} onClick={openTenantPicker}>
        <span className="tf-avatar tf-avatar--brand tf-avatar--sm">{initials(tenant.name)}</span>
        <span>
          <b>{tenant.name}</b>
          <small>{tenant.plan}</small>
        </span>
        <Icon name="down" />
      </Press>

      <nav ref={nav} className="tf-sidebar__nav" aria-label="Main navigation">
        {groups.map((g) => (
          <div key={g.l}>
            <div className="tf-sidebar__group">{g.l}</div>
            {g.t.map(([label, route]) => {
              const badge = navBadge(route, counts, can('all'))
              return (
                <Anchor
                  key={route}
                  href={`/${route}`}
                  className="tf-nav-item"
                  aria-current={route === current ? 'page' : undefined}
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    go(route)
                  }}
                >
                  <RouteIcon route={route} />
                  <span>{label}</span>
                  {badge ? (
                    <span className="tf-nav-item__badge" data-tone={badge.quiet ? undefined : badge.warn ? 'warning' : 'danger'}>
                      {badge.n}
                    </span>
                  ) : null}
                </Anchor>
              )
            })}
          </div>
        ))}
      </nav>

      {drawer.offCanvas ? <div className="tf-sidebar__me">
        <span className="tf-avatar tf-avatar--brand">{initials(me.n)}</span>
        <span>
          <b>{me.n}</b>
          <small>{roleLabel}</small>
        </span>
        <IconButton size="icon" variant="inverse" label="Sign out" onClick={() => go('signin')}>
          <Icon name="logout" />
        </IconButton>
      </div> : null}
    </aside>
  )
}
