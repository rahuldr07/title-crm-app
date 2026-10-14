import { useState } from 'react'
import { Banner, Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Checkbox } from '@/shared/ui/Controls'
import { Row, Rows } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { Seg } from '@/shared/ui/Tabs'
import { cx } from '@/shared/ui/style'
import type { Alert } from '@/domain/alerts/alerts'
import { KIND_ICON, noticeFrom, preferenceChange } from '@/domain/notifications/notifications.map'
import { useNoticeList, useNoticeWrites, useNoticeWritesPending, usePreferences } from '@/domain/notifications/useNotificationsServer'

type View = 'Messages' | 'Preferences'

function Preferences() {
  const prefs = usePreferences()
  const writes = useNoticeWrites()
  const busy = useNoticeWritesPending()
  const [fault, setFault] = useState<string | null>(null)

  if (prefs.isPending) return <Note>Loading your preferences.</Note>
  if (prefs.isError || !prefs.data) {
    return (
      <Banner kind="d" icon="⚑" title="Your preferences could not be read">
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
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Note plain size="body">
        Choose where each kind of notice reaches you. A notice with both off is still counted on the dashboard, only you are not told.
      </Note>
      <div className="rows">
        {list.map((p) => (
          <div className="rw" key={p.kind}>
            <span>{KIND_ICON[p.kind]}</span>
            <span>
              <b>{p.label}</b>
            </span>
            <span className="flex gap-4">
              <Checkbox label={`${p.label}, in the app`} checked={p.in_app} disabled={busy} onChange={(e) => void set(p.kind, 'in_app', e.target.checked)} />
              <span aria-hidden>In app</span>
              <Checkbox label={`${p.label}, by email`} checked={p.email} disabled={busy} onChange={(e) => void set(p.kind, 'email', e.target.checked)} />
              <span aria-hidden>Email</span>
            </span>
          </div>
        ))}
      </div>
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
      <Banner kind="d" icon="⚑" title="Your messages could not be read">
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
          <Banner kind="d" icon="⚑" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      {items.length ? (
        <>
          <Rows>
            {items.map((n) => (
              <Row
                key={n.id}
                icon={<span className={cx(n.unread ? 'bad' : 'gr', 'text-lead')}>{KIND_ICON[n.kind]}</span>}
                title={n.unread ? n.title : <span className="gr">{n.title}</span>}
                detail={`${n.body.split('\n')[0] ?? ''} · ${n.when}${n.unread ? ' · unread' : ''}`}
                right={n.go ? <span className="gr">→</span> : null}
                onClick={() => void open(n)}
              />
            ))}
          </Rows>
          {list.hasNextPage ? (
            <Note top={10}>
              <Btn variant="ghost" small disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                Older messages
              </Btn>
            </Note>
          ) : null}
          <Note size="label" top={12}>
            {unread ? `${unread} unread. ` : 'Everything is read. '}
            <Btn variant="ghost" small disabled={busy || !unread} onClick={() => void writes.readAll().then((o) => setFault(o.error))}>
              Mark all read
            </Btn>
          </Note>
        </>
      ) : (
        <div className="empty py-6.5 px-2.5">
          <Empty icon="✓">No messages yet.</Empty>
        </div>
      )}
    </>
  )
}

export function NoticePanel({ alerts, go }: { alerts: Alert[]; go: (route: string) => void }) {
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
              <Note plain size="body">
                Needs attention now
              </Note>
              <Rows>
                {alerts.map((a) => (
                  <Row
                    key={a.k}
                    icon={<span className={cx(a.sev === 'bad' ? 'bad' : 'warn', 'text-lead')}>{a.sev === 'bad' ? '⚑' : '◷'}</span>}
                    title={a.t}
                    detail={a.d}
                    right={<span className="gr">→</span>}
                    onClick={() => go(a.go)}
                  />
                ))}
              </Rows>
              <Note plain size="body" top={14}>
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
