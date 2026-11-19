import { useSession } from '@/domain/auth/SessionProvider'
import { useCoverage } from '@/domain/counties/counties'
import type { Alert } from '@/domain/alerts/alerts'
import { markAllRead, markRead, type InboxItem } from '@/domain/notifications/seedInbox'
import { useGo } from '@/shared/hooks/useGo'
import { now } from '@/shared/lib/clock'
import { fmtDT, fmtTime, iso, toIst, TZ, TZ2 } from '@/shared/lib/format'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { List } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { Peek } from '@/shared/ui/Peek'
import { Icon } from './navIcons'
import { NoticePanel } from './NoticePanel'
import { AlertRow } from './AlertRow'

const sameDay = (a: Date, b: Date) => iso(a) === iso(b)

export default function Notices({
  open,
  onOpenChange,
  items,
  unread,
  server,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: InboxItem[]
  unread: number
  server: boolean
}) {
  const navigate = useGo()
  const { can } = useSession()
  const { check } = useCoverage()
  const staffTime = !can('all')
  const when = (d: Date) => {
    const shown = staffTime ? toIst(d) : d
    return `${sameDay(shown, staffTime ? toIst(now()) : now()) ? fmtTime(shown) : fmtDT(shown)} ${staffTime ? TZ2 : TZ}`
  }
  const go = (route: string) => {
    onOpenChange(false)
    navigate({ to: `/${route}` })
  }
  const visit = (a: Alert) => {
    markRead(a)
    go(a.go)
  }

  const seed = items.length ? (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-13 font-semibold">{unread ? `${unread} unread` : 'Everything here is read'}</span>
        {unread ? (
          <Btn variant="outline" size="sm" onClick={() => markAllRead(items)}>
            Mark all read
          </Btn>
        ) : null}
      </div>
      <List>
        {items.map((a) => (
          <AlertRow key={a.k} a={a} when={when} open={() => visit(a)} />
        ))}
      </List>
      {items.some((a) => a.go === 'linkcheck') ? (
        <Note size="label" top={12}>
          Link alerts go to {check.notify === 'admins' ? 'company admins' : check.notify}.
          {can('all') ? ' Change who in Settings, under Counties and links.' : ''}
        </Note>
      ) : null}
    </>
  ) : (
    <Empty icon={<Icon name="check" />}>Nothing needs your attention.</Empty>
  )

  return (
    <Peek title="Notifications" open={open} onOpenChange={onOpenChange}>
      {server ? <NoticePanel alerts={items} when={when} visit={visit} go={go} /> : seed}
    </Peek>
  )
}
