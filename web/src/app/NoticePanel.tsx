import { useState } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Checkbox } from '@/shared/ui/Controls'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Tabs'
import { cx } from '@/shared/ui/style'
import type { Alert } from '@/domain/alerts/alerts'
import type { InboxItem } from '@/domain/notifications/seedInbox'
import type { NotificationKind } from '@/domain/notifications/notifications.api'
import { noticeFrom, preferenceChange } from '@/domain/notifications/notifications.map'
import { useNoticeList, useNoticeWrites, useNoticeWritesPending, usePreferences } from '@/domain/notifications/useNotificationsServer'
import { Icon, type IconName } from './navIcons'
import { AlertRow } from './AlertRow'

const KIND: Record<NotificationKind, IconName> = { link_check_failed: 'link', order_breached: 'clock', lead_follow_up: 'target', security_alert: 'lock' }

const kindIcon = (kind: NotificationKind, className?: string) => (
  <span className={cx('flex [&>svg]:size-4.5', className)}>
    <Icon name={KIND[kind]} />
  </span>
)

type View = 'Messages' | 'Preferences'

function Preferences() {
  const prefs = usePreferences()
  const writes = useNoticeWrites()
  const busy = useNoticeWritesPending()
  const [fault, setFault] = useState<string | null>(null)

  if (prefs.isPending) return <Note>Loading your preferences.</Note>
  if (prefs.isError || !prefs.data) {
    return (
      <Banner tone="danger" title="Your preferences could not be read">
        Close this and open it again to retry.
      </Banner>
    )
  }
  const list = prefs.data
  const set = async (kind: (typeof list)[number]['kind'], channel: 'in_app' | 'email', on: boolean) => {
    setFault(null)
    const out = await writes.prefer(preferenceChange(list, kind, channel, on))
    if (out.error) setFault(out.error)
  }
  return (
    <>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Note size="body">
        Choose where each kind of notice reaches you: in the app, by email, or both.
      </Note>
      <List>
        {list.map((p) => (
          <ListItem
            key={p.kind}
            icon={kindIcon(p.kind)}
            title={p.label}
            right={
              <span className="flex gap-4">
                <Checkbox label={`${p.label}, in the app`} checked={p.in_app} disabled={busy} onChange={(e) => void set(p.kind, 'in_app', e.target.checked)} />
                <span aria-hidden>In app</span>
                <Checkbox label={`${p.label}, by email`} checked={p.email} disabled={busy} onChange={(e) => void set(p.kind, 'email', e.target.checked)} />
                <span aria-hidden>Email</span>
              </span>
            }
          />
        ))}
      </List>
    </>
  )
}

function Messages({ go }: { go: (route: string) => void }) {
  const list = useNoticeList()
  const writes = useNoticeWrites()
  const busy = useNoticeWritesPending()
  const [fault, setFault] = useState<string | null>(null)
  const items = (list.data?.pages ?? []).flatMap((p) => p.items).map(noticeFrom)
  const unread = list.data?.pages[0]?.unread_count ?? 0

  if (list.isPending) return <Note>Loading your messages.</Note>
  if (list.isError) {
    return (
      <Banner tone="danger" title="Your messages could not be read">
        Close this and open it again to retry.
      </Banner>
    )
  }

  const open = async (n: (typeof items)[number]) => {
    if (n.unread) {
      const out = await writes.read(n.id)
      if (out.error) return setFault(out.error)
    }
    if (n.go) go(n.go)
  }

  return (
    <>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      {items.length ? (
        <>
          <List>
            {items.map((n) => (
              <ListItem
                key={n.id}
                icon={kindIcon(n.kind, n.unread ? 'text-destructive-strong' : undefined)}
                title={n.title}
                detail={`${n.body.split('\n')[0] ?? ''} · ${n.when}${n.unread ? ' · unread' : ''}`}
                right={n.go ? <span className="flex [&>svg]:size-4"><Icon name="right" /></span> : null}
                onClick={() => void open(n)}
              />
            ))}
          </List>
          {list.hasNextPage ? (
            <Note top={10}>
              <Btn variant="outline" size="sm" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                Older messages
              </Btn>
            </Note>
          ) : null}
          <Note size="label" top={12}>
            {unread ? `${unread} unread. ` : 'Everything is read. '}
            <Btn variant="outline" size="sm" busy={busy} disabled={!unread} why="Nothing is unread." onClick={() => void writes.readAll().then((o) => setFault(o.error))}>
              Mark all read
            </Btn>
          </Note>
        </>
      ) : (
        <Empty icon={<Icon name="check" />}>No messages yet.</Empty>
      )}
    </>
  )
}

export function NoticePanel({ alerts, when, visit, go }: { alerts: InboxItem[]; when: (d: Date) => string; visit: (a: Alert) => void; go: (route: string) => void }) {
  const [view, setView] = useState<View>('Messages')
  return (
    <>
      <Seg
        label="Notification view"
        options={[
          ['Messages', 'Messages'],
          ['Preferences', 'Preferences'],
        ]}
        value={view}
        onChange={setView}
        style={{ marginBottom: 12 }}
      />
      {view === 'Preferences' ? (
        <Preferences />
      ) : (
        <>
          {alerts.length ? (
            <>
              <Note size="body">
                Needs attention now
              </Note>
              <List>
                {alerts.map((a) => (
                  <AlertRow key={a.k} a={a} when={when} open={() => visit(a)} />
                ))}
              </List>
              <Note size="body" top={14}>
                Messages
              </Note>
            </>
          ) : null}
          <Messages go={go} />
        </>
      )}
    </>
  )
}
