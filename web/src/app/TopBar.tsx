import type { RefObject } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { fmtTime, initials, toIst, TZ, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { ROUTE_LABEL } from '@/shared/lib/navMenu'
import { useNotifications } from './useNotifications'
import { bellLabel } from '@/domain/notifications/notifications.map'
import { SIDENAV_ID, type Drawer } from './drawer'
import { Btn, IconButton, Press } from '@/shared/ui/Button'
import { Peek } from '@/shared/ui/Peek'
import { Zone } from '@/shared/ui/Zone'
import { Icon } from './navIcons'

export function TopBar({
  current,
  drawer,
  burger,
  onToggle,
  onSearch,
  notices,
  onNotices,
}: {
  current: string
  drawer: Drawer
  burger: RefObject<HTMLButtonElement | null>
  onToggle: () => void
  onSearch: () => void
  notices: boolean
  onNotices: (open: boolean) => void
}) {
  const { me, tenant, theme, toggleTheme, roleLabel, can } = useSession()
  const navigate = useGo()
  const { list, unread, body } = useNotifications(() => onNotices(false))

  const label = ROUTE_LABEL[current]
  const crumb = label ? `${tenant.name} · ${label}` : tenant.name

  const hasDash = can('all')
  const target = hasDash ? '/dash' : '/mywork'
  const targetLabel = hasDash ? 'dashboard' : 'my work'
  const atTarget = target === `/${current}`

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

      {atTarget ? null : (
        <Btn
          variant="outline"
          size="sm"
          aria-label={`Back to ${targetLabel}`}
          title={`Back to ${targetLabel}`}
          onClick={() => navigate({ to: target })}
        >
          ←<span className="max-[820px]:hidden">{hasDash ? 'Dashboard' : 'My work'}</span>
        </Btn>
      )}

      <span className="tf-crumb" title={crumb}>
        {label ? (
          <>
            {tenant.name} · <b>{label}</b>
          </>
        ) : (
          tenant.name
        )}
      </span>

      <span className="tf-clock max-[820px]:hidden">
        <b>
          {fmtTime(now())} <Zone z={TZ} />
        </b>{' '}
        · {fmtTime(toIst(now()))} <Zone z={TZ2} />
      </span>

      <Btn
        variant="outline"
        className="tf-topbar__search"
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onSearch}
      >
        <Icon name="search" />
        <span className="max-[820px]:hidden">Search</span>
        <kbd className="tf-kbd max-[820px]:hidden pointer-coarse:hidden" aria-hidden>
          Ctrl K
        </kbd>
      </Btn>

      <IconButton size="icon" label={bellLabel(unread, list.length)} onClick={() => onNotices(true)}>
        <Icon name="bell" />
        {list.length || unread ? <span className="tf-dot" data-tone={list.some((a) => a.sev === 'bad') ? 'danger' : 'warning'} /> : null}
      </IconButton>

      <IconButton
        size="icon"
        label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-pressed={theme === 'dark'}
        onClick={toggleTheme}
      >
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </IconButton>

      <Press
        className="tf-who"
        label={DEMO_IDENTITY ? 'Account — switch who you are signed in as' : 'Account'}
        onClick={() => navigate({ to: '/signin' })}
      >
        <span className="tf-avatar tf-avatar--brand tf-avatar--sm">{initials(me.n)}</span>
        <span className="tf-who__id max-[820px]:hidden">
          <b>{me.n}</b>
          <small>{roleLabel}</small>
        </span>
      </Press>

      <Peek title="Notifications" eyebrow="Inbox" open={notices} onOpenChange={onNotices}>
        {body}
      </Peek>
    </header>
  )
}
