import type { WireDraft } from '@/domain/intake/intake.api'
import { batchOf, chipOf, placeOf, type Names } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { TZ, fmtTime } from '@/shared/lib/format'
import { Btn, Press } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { whenOf } from '@/features/production/orders/inbox/draftText'

export function InboxQueue({
  drafts,
  current,
  onPick,
  head,
  names,
  server,
  id,
  hidden,
  onHide,
}: {
  drafts: readonly WireDraft[]
  current: string | null
  onPick: (id: string) => void
  head: string
  names: Names
  server: boolean
  id: string
  hidden: boolean
  onHide: (() => void) | null
}) {
  return (
    <nav id={id} hidden={hidden} aria-label="Emails" className="min-w-0 @min-[52rem]:sticky @min-[52rem]:top-(--topbar-height) @min-[52rem]:max-h-[calc(100dvh-var(--topbar-height))] @min-[52rem]:overflow-auto">
      <div className="flex items-center gap-2 px-1 pb-2">
        <p className="min-w-0 flex-1 text-sm font-semibold">
          {head}
          <span className="font-normal text-ink2"> · rush first, then oldest</span>
        </p>
        {onHide ? (
          <Btn size="sm" variant="ghost" aria-expanded="true" aria-controls={id} data-fold="" onClick={onHide}>
            Hide list
          </Btn>
        ) : null}
      </div>
      <ul className="flex gap-2 overflow-x-auto pb-2 @min-[52rem]:flex-col @min-[52rem]:overflow-visible">
        {drafts.map((d) => {
          const chip = chipOf(d)
          const where = placeOf(d) ?? d.message.subject ?? 'No address read'
          const client = d.client_id ? names.code(d.client_id) : (d.message.from_name ?? d.message.from_address)
          const time = `${fmtTime(whenOf(d.message.received_at, server))} ${TZ}`
          const rush = d.tier === 'rush'
          const batch = batchOf(d)
          return (
            <li key={d.id} className="w-72 flex-none @min-[52rem]:w-auto">
              <Press
                label={[where, client, batch, time, rush ? 'Rush' : null, chip.text].filter(Boolean).join(', ')}
                aria-current={d.id === current || undefined}
                onClick={() => onPick(d.id)}
                className={cn('flex w-full flex-col gap-0.5 rounded-ctl px-3 py-1.5 text-left hover:bg-surface2', d.id === current && 'bg-accent-soft hover:bg-accent-soft')}
              >
                <span className="truncate text-sm font-semibold">{where}</span>
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className={cn('grow text-13 whitespace-nowrap text-ink2', d.client_id ? 'shrink-0' : 'min-w-0 truncate')}>{[client, time, d.orders_in_mail > 1 ? `${d.position + 1}/${d.orders_in_mail}` : null].filter(Boolean).join(' · ')}</span>
                  {rush ? <Chip kind="d">Rush</Chip> : null}
                  <span title={chip.text} className="flex min-w-0 [&>.tf-badge]:min-w-0">
                    <Chip kind={chip.tone}>
                      <span className="min-w-0 truncate">{chip.text}</span>
                    </Chip>
                  </span>
                </span>
              </Press>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
