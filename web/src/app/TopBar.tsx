import { lazy, Suspense, useState, type RefObject } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { useSession } from '@/domain/auth/SessionProvider'
import { fmtTime, initials, toIst, TZ, TZ2 } from '@/shared/lib/format'
import { now } from '@/shared/lib/clock'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { PERSISTS } from '@/shared/lib/persisted'
import { RESET_DEMO_CONFIRM } from './resetDemo'
import { AppError } from '@/shared/lib/errors'
import { Refusal } from '@/shared/lib/refusal'
import { useConfirm } from '@/shared/ui/Confirm'
import { SIDENAV_ID, type Drawer } from './drawer'
import { Btn, IconButton, Press } from '@/shared/ui/Button'
import { THEMES, setAppearance, useThemeId } from '@/shared/lib/appearance'
import { RowActions } from '@/shared/ui/RowActions'
import { Zone } from '@/shared/ui/Zone'
import { Icon } from './navIcons'
import { useBell } from './useBell'
import { onApple, searchScope } from './paletteKey'
import { useChatBadge } from '@/domain/chat/chatBadge'
import { CHAT_PANEL_ID } from '@/domain/chat/chatPanel'

const Notices = lazy(() => import('./Notices'))

const KEY = typeof navigator !== 'undefined' && onApple(navigator.platform) ? '⌘K' : 'Ctrl K'

export function TopBar({
  drawer,
  burger,
  onToggle,
  onSearch,
  onHelp,
  notices,
  onNotices,
  chatOpen,
  onChat,
}: {
  drawer: Drawer
  burger: RefObject<HTMLButtonElement | null>
  onToggle: () => void
  onSearch: () => void
  onHelp: () => void
  notices: boolean
  onNotices: (open: boolean) => void
  chatOpen: boolean | undefined
  onChat: () => void
}) {
  const { me, roleLabel, account, tenant, signOut } = useSession()
  const navigate = useGo()
  const confirm = useConfirm()
  const bell = useBell()
  const themeId = useThemeId()
  const dark = THEMES.find((t) => t.id === themeId)?.mode === 'night'
  const chat = useChatBadge()
  const unread = chat.direct + chat.mentions
  const [bellUsed, setBellUsed] = useState(false)
  if (notices && !bellUsed) setBellUsed(true)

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

      {drawer.offCanvas ? null : (
        <Btn variant="outline" className="tf-topbar__search" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
          <Icon name="search" />
          <span className="truncate">Search {searchScope(me)}</span>
          <kbd className="tf-kbd shrink-0 max-[1099px]:hidden pointer-coarse:hidden" aria-hidden>
            {KEY}
          </kbd>
        </Btn>
      )}

      <span className="tf-clock">
        <span>
          <b>{fmtTime(toIst(now()))}</b> <Zone z={TZ2} />
          <span className="max-[1023px]:hidden"> · your time</span>
        </span>
        <span className="max-[359px]:hidden">
          <b>{fmtTime(now())}</b> <Zone z={TZ} />
          <span className="max-[1023px]:hidden"> · client time</span>
        </span>
      </span>

      {drawer.offCanvas ? (
        <IconButton size="icon" label="Search" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
          <Icon name="search" />
        </IconButton>
      ) : null}

      <IconButton size="icon" label={`Chat, ${unread} unread`} aria-controls={chatOpen === undefined ? undefined : CHAT_PANEL_ID} aria-expanded={chatOpen} aria-keyshortcuts="C" onClick={onChat}>
        <Icon name="chat" />
        {unread ? (
          <span className="tf-dot" aria-hidden>
            {unread > 9 ? '9+' : unread}
          </span>
        ) : null}
      </IconButton>

      <span className="contents max-[640px]:hidden">
        <IconButton size="icon" label={dark ? 'Switch to the light theme' : 'Switch to the dark theme'} onClick={() => setAppearance({ mode: dark ? 'day' : 'night' })}>
          <Icon name={dark ? 'sun' : 'moon'} />
        </IconButton>
      </span>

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
            <span className="tf-who__id max-[1099px]:hidden">
              <b>{me.n}</b>
              {roleLabel}
            </span>
          </Press>
        }
        actions={[
          { label: 'My profile', onSelect: () => navigate({ to: '/me/profile' }) },
          ...(account ? [{ label: 'Security', onSelect: () => navigate({ to: '/security' }) }] : []),
          ...(account ? [{ label: 'Notifications', onSelect: () => navigate({ to: '/settings/notifications' }) }] : []),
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
          {
            label: DEMO_IDENTITY ? 'Sign out or switch person…' : 'Sign out…',
            danger: true,
            onSelect: () =>
              confirm({
                intent: 'check',
                title: `Sign out of ${tenant.name}?`,
                body: DEMO_IDENTITY ? 'Anything typed and not saved is lost. You can then sign in as someone else.' : 'Anything typed and not saved is lost.',
                confirm: 'Sign out',
                cancel: 'Stay signed in',
                onConfirm: async () => {
                  try {
                    await signOut()
                  } catch (error) {
                    throw new Refusal(`${error instanceof AppError ? error.message : 'Sign-out did not go through.'} You are still signed in.`)
                  }
                  navigate({ to: '/signin', replace: true })
                },
              }),
          },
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
