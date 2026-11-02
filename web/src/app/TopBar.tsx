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
import { Btn, IconButton } from '@/shared/ui/Button'

export function TopBar({
  current,
  drawer,
  burger,
  onToggle,
  onSearch,
}: {
  current: string
  drawer: Drawer
  burger: RefObject<HTMLButtonElement | null>
  onToggle: () => void
  onSearch: () => void
}) {
  const { me, tenant, theme, toggleTheme, roleLabel, can } = useSession()
  const navigate = useGo()
  const { list, unread, open: openAlerts } = useNotifications()

  const worst = list.some((a) => a.sev === 'bad') ? 'var(--bad)' : 'var(--warn)'
  const label = ROUTE_LABEL[current]
  const crumb = label ? `${tenant.name} · ${label}` : tenant.name

  const hasDash = can('all')
  const target = hasDash ? '/dash' : '/mywork'
  const targetLabel = hasDash ? 'dashboard' : 'my work'
  const atTarget = target === `/${current}`

  return (
    <header className="top">
      <IconButton
        size="icon"
        className="ic burger"
        ref={burger}
        label={drawer.burgerLabel}
        aria-expanded={drawer.open}
        aria-controls={SIDENAV_ID}
        onClick={onToggle}
      >
        ☰
      </IconButton>

      {atTarget ? null : (
        <Btn
          variant="outline"
          size="sm"
          className="backbtn"
          aria-label={`Back to ${targetLabel}`}
          title={`Back to ${targetLabel}`}
          onClick={() => navigate({ to: target })}
        >
          ←<span className="lbl">{hasDash ? 'Dashboard' : 'My work'}</span>
        </Btn>
      )}

      <span className="gr crumb text-small" title={crumb}>
        {crumb}
      </span>

      <div className="clock whitespace-nowrap">
        <b>
          {fmtTime(now())} {TZ}
        </b>{' '}
        <span>
          · {fmtTime(toIst(now()))} {TZ2}
        </span>
      </div>

      <Btn
        variant="outline"
        size="sm"
        className="flex-none"
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onSearch}
      >
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
          <circle cx="6" cy="6" r="4.5" />
          <path d="m9.5 9.5 3.5 3.5" />
        </svg>
        <span className="max-[820px]:hidden">Search</span>
        <kbd className="rounded-sm border border-hair px-1 font-mono text-mini font-medium max-[820px]:hidden pointer-coarse:hidden" aria-hidden>
          Ctrl K
        </kbd>
      </Btn>

      <IconButton
        size="icon"
        className="ic"
        label={bellLabel(unread, list.length)}
        onClick={openAlerts}
      >
        🔔
        {list.length || unread ? <span className="dot" style={{ background: worst }} /> : null}
      </IconButton>

      <IconButton
        size="icon"
        className="ic"
        label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        aria-pressed={theme === 'dark'}
        onClick={toggleTheme}
      >
        ◐
      </IconButton>

      <IconButton
        className="who h-auto"
        label={DEMO_IDENTITY ? 'Account — switch who you are signed in as' : 'Account'}
        onClick={() => navigate({ to: '/signin' })}
      >
        <span className="ava w-6.5 h-6.5 text-mini">
          {initials(me.n)}
        </span>
        <span className="who-id">
          <b>{me.n}</b>
          <span className="gr">{roleLabel}</span>
        </span>
      </IconButton>
    </header>
  )
}
