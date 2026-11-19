import { useState, type ReactNode } from 'react'
import type { NotificationKind } from '@/domain/notifications/notifications.api'
import { preferenceChange } from '@/domain/notifications/notifications.map'
import { useNoticeWrites, useNoticeWritesPending, usePreferences } from '@/domain/notifications/useNotificationsServer'
import { Banner } from '@/shared/ui/Banner'
import { Switch } from '@/shared/ui/Controls'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'

type Channel = 'in_app' | 'email'

interface Change {
  kind: NotificationKind
  channel: Channel
  on: boolean
}

const CHANNELS: [Channel, string, string][] = [
  ['in_app', 'In the app', 'in the app'],
  ['email', 'Email', 'by email'],
]

export function NoticePreferences(): ReactNode {
  const prefs = usePreferences()
  const writes = useNoticeWrites()
  const busy = useNoticeWritesPending()
  const [fault, setFault] = useState<string | null>(null)
  const [change, setChange] = useState<Change | null>(null)

  if (prefs.isPending) return <Note>Loading your preferences.</Note>
  if (prefs.isError || !prefs.data) {
    return (
      <Banner tone="danger" title="Your preferences could not be read">
        Close this and open it again to retry.
      </Banner>
    )
  }
  const list = prefs.data
  const set = async (next: Change) => {
    if (change) return
    setFault(null)
    setChange(next)
    const out = await writes.prefer(preferenceChange(list, next.kind, next.channel, next.on))
    setChange(null)
    if (out.error) setFault(out.error)
  }
  const shown = (kind: NotificationKind, channel: Channel, saved: boolean) => (change?.kind === kind && change.channel === channel ? change.on : saved)
  return (
    <>
      <Note size="body" margin="0 0 12px">
        Choose where each kind of notice reaches you.
      </Note>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" title="Your choice was not saved." margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <List>
        {list.map((p) => (
          <ListItem
            key={p.kind}
            wrap
            title={p.label}
            right={
              <span className="flex gap-4">
                {CHANNELS.map(([channel, head, spoken]) => (
                  <span key={channel} className="grid justify-items-center gap-1 text-13 text-ink2">
                    <span aria-hidden>{head}</span>
                    <Switch
                      label={`${p.label}, ${spoken}`}
                      checked={shown(p.kind, channel, p[channel])}
                      disabled={busy || !!change}
                      onChange={(on) => void set({ kind: p.kind, channel, on })}
                    />
                  </span>
                ))}
              </span>
            }
          />
        ))}
      </List>
    </>
  )
}
