import { companyStore } from '@/domain/company/companyStore'
import { lazy, Suspense, useState, type RefObject } from 'react'
import { useRouterState } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { mayVisit, routeNeeds } from '@/domain/auth/permissions'
import { personById } from '@/domain/people/roster'
import { leadById } from '@/domain/leads/leads'
import { fmtTime, initials, toIst, TZ, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { PERSISTS } from '@/shared/lib/persisted'
import { RESET_DEMO_CONFIRM } from './resetDemo'
import { useConfirm } from '@/shared/ui/Confirm'
import { SIDENAV_ID, type Drawer } from './drawer'
import { Btn, IconButton, Press } from '@/shared/ui/Button'
import { Anchor } from '@/shared/ui/Anchor'
import { RowActions } from '@/shared/ui/RowActions'
import { Zone } from '@/shared/ui/Zone'
import { Icon } from './navIcons'
import { useBell } from './useBell'
import { onApple } from './paletteKey'
import { trailOf, type Crumb } from './trail'
import { hostAt, partsFor } from './parts'
import { whoOf } from '@/domain/auth/menu'
import { loanOwner } from '@/domain/loans/loanStore'

const Notices = lazy(() => import('./Notices'))

const KEY = typeof navigator !== 'undefined' && onApple(navigator.platform) ? '⌘K' : 'Ctrl K'

function Trail({ crumbs }: { crumbs: Crumb[] }) {
  const navigate = useGo()
  return (
    <nav className="tf-crumb" aria-label="Breadcrumb">
      {crumbs.length ? (
        <ol>
          {crumbs.map((c) => (
            <li key={c.label} aria-current={c.to ? undefined : 'page'}>
              {c.to ? (
                <Anchor
                  href={c.to}
                  onClick={(e) => {
                    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
                    e.preventDefault()
                    navigate({ to: c.to ?? '/', search: c.search })
                  }}
                >
                  {c.label}
                </Anchor>
              ) : (
                <b>{c.label}</b>
              )}
            </li>
          ))}
        </ol>
      ) : null}
    </nav>
  )
}

export function TopBar({
  drawer,
  burger,
  onToggle,
  onSearch,
  onHelp,
  notices,
  onNotices,
}: {
  drawer: Drawer
  burger: RefObject<HTMLButtonElement | null>
  onToggle: () => void
  onSearch: () => void
  onHelp: () => void
  notices: boolean
  onNotices: (open: boolean) => void
}) {
  const { me, roleLabel, can, account } = useSession()
  const navigate = useGo()
  const confirm = useConfirm()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const bell = useBell()
  const [bellUsed, setBellUsed] = useState(false)
  if (notices && !bellUsed) setBellUsed(true)

  const roster = routeNeeds('people')
  const crumbs = trailOf(pathname, {
    may: (to) => {
      const host = hostAt(to)
      return mayVisit(me, to) && (!host || partsFor(host, whoOf(me)).length > 0)
    },
    name: (id) => personById(id)?.n,
    mine: (id) => id === me.id,
    lead: (id) => leadById(id)?.co,
    staffParent: !roster || can(roster),
    loan: loanOwner,
    role: (id) => companyStore.get().roles.find((r) => r.id === id)?.n,
  })
  const shown = drawer.offCanvas ? crumbs.slice(-1) : crumbs.length > 1 ? crumbs : []

  return (
    <header className="tf-topbar">
      {drawer.offCanvas ? (
        <IconButton
          size="icon"
          ref={burger}
          label={drawer.burgerLabel}
          aria-expanded={drawer.open}
          aria-controls={SIDENAV_ID}
          onClick={onToggle}
        >
          <Icon name="menu" />
        </IconButton>
      ) : null}

      <Trail crumbs={shown} />

      <span className="tf-clock max-[1279px]:hidden">
        <b>
          {fmtTime(now())} <Zone z={TZ} />
        </b>{' '}
        · {fmtTime(toIst(now()))} <Zone z={TZ2} />
      </span>

      <Btn
        variant="outline"
        className="tf-topbar__search max-[1199px]:min-w-0"
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onSearch}
      >
        <Icon name="search" />
        <span className="max-[1023px]:hidden">Search</span>
        <kbd className="tf-kbd max-[1199px]:hidden pointer-coarse:hidden" aria-hidden>
          {KEY}
        </kbd>
      </Btn>

      <IconButton size="icon" label={bell.label} onClick={() => onNotices(true)}>
        <Icon name="bell" />
        {bell.count ? (
          <span className="tf-dot" data-tone={bell.tone} aria-hidden>
            {bell.count > 9 ? '9+' : bell.count}
          </span>
        ) : null}
      </IconButton>

      <RowActions
        name="your account"
        head={
          <span className="grid gap-0.5 text-foreground">
            <b className="text-sm">{me.n}</b>
            <span>{roleLabel}</span>
          </span>
        }
        trigger={
          <Press className="tf-who" label={`Account menu for ${me.n}`}>
            <span className="tf-avatar tf-avatar--brand tf-avatar--sm">{initials(me.n)}</span>
            <span className="tf-who__id max-[1199px]:hidden">
              <b>{me.n}</b>
              <small>{roleLabel}</small>
            </span>
            <Icon name="down" />
          </Press>
        }
        actions={[
          { label: 'My profile', onSelect: () => navigate({ to: '/people/$personId', params: { personId: me.id } }) },
          ...(account ? [{ label: 'Security and devices', onSelect: () => navigate({ to: '/security' }) }] : []),
          { label: 'Appearance', onSelect: () => navigate({ to: '/settings/appearance' }) },
          { label: 'Keyboard shortcuts', onSelect: onHelp },
          ...(PERSISTS
            ? [
                {
                  label: 'Reset demo data…',
                  onSelect: () => confirm(RESET_DEMO_CONFIRM),
                },
              ]
            : []),
          { label: DEMO_IDENTITY ? 'Sign out or switch person…' : 'Sign out…', danger: true, onSelect: () => navigate({ to: '/signin' }) },
        ]}
      />

      {bellUsed ? (
        <Suspense fallback={null}>
          <Notices open={notices} onOpenChange={onNotices} items={bell.inbox.items} unread={bell.count} server={bell.server} />
        </Suspense>
      ) : null}
    </header>
  )
}
