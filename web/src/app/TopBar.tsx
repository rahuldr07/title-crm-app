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
import { RowActions } from '@/shared/ui/RowActions'
import { Peek } from '@/shared/ui/Peek'
import { Zone } from '@/shared/ui/Zone'
import { Icon } from './navIcons'

const PAGE_LABEL: Record<string, string> = { staff: 'Staff', security: 'Security' }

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
  const { me, tenant, theme, toggleTheme, roleLabel, can, account } = useSession()
  const navigate = useGo()
  const { list, unread, body } = useNotifications(() => onNotices(false))

  const label = ROUTE_LABEL[current] ?? PAGE_LABEL[current]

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

      <span className="tf-crumb" title={label ?? tenant.name}>
        {label ? <b>{label}</b> : tenant.name}
      </span>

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
          Ctrl K
        </kbd>
      </Btn>

      <IconButton size="icon" label={bellLabel(unread, list.length)} onClick={() => onNotices(true)}>
        <Icon name="bell" />
        {list.length || unread ? <span className="tf-dot" data-tone={list.some((a) => a.sev === 'bad') ? 'danger' : 'warning'} /> : null}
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
          { label: 'My profile', onSelect: () => navigate({ to: '/staff/$personId', params: { personId: me.id } }) },
          ...(account ? [{ label: 'Security and devices', onSelect: () => navigate({ to: '/security' }) }] : []),
          { label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', onSelect: toggleTheme },
          { label: DEMO_IDENTITY ? 'Sign out or switch person…' : 'Sign out…', danger: true, onSelect: () => navigate({ to: '/signin' }) },
        ]}
      />

      <Peek title="Notifications" eyebrow="Inbox" open={notices} onOpenChange={onNotices}>
        {body}
      </Peek>
    </header>
  )
}
