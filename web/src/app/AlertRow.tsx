import type { InboxItem } from '@/domain/notifications/seedInbox'
import { ListItem } from '@/shared/ui/List'
import { cx } from '@/shared/ui/style'
import { Icon } from './navIcons'

export function AlertRow({ a, open, when }: { a: InboxItem; open: () => void; when: (d: Date) => string }) {
  return (
    <ListItem
      icon={
        <span className={cx(a.sev === 'bad' ? 'text-destructive-strong' : 'text-warning-strong', 'flex [&>svg]:size-4.5')}>
          <Icon name={a.sev === 'bad' ? 'flag' : 'clock'} />
        </span>
      }
      title={a.t}
      detail={`${a.d} · since ${when(a.since)}${a.unread ? ' · unread' : ''}`}
      right={
        <span className="flex items-center gap-2 [&>svg]:size-4">
          {a.unread ? <span className="size-2 rounded-full bg-primary" aria-hidden /> : null}
          <Icon name="right" />
        </span>
      }
      onClick={open}
    />
  )
}
