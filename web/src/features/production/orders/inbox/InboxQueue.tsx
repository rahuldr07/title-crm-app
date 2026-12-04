import type { WireDraft } from '@/domain/intake/intake.api'
import { batchOf, chipOf, placeOf, type Names } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { TZ, fmtTime } from '@/shared/lib/format'
import { Press } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { whenOf } from './draftText'

export function InboxQueue({
  drafts,
  current,
  onPick,
  head,
  names,
  server,
}: {
  drafts: readonly WireDraft[]
  current: string | null
  onPick: (id: string) => void
  head: string
  names: Names
  server: boolean
}) {
  return (
    <nav aria-label="Emails" className="min-w-0 @min-[52rem]:sticky @min-[52rem]:top-(--topbar-height) @min-[52rem]:max-h-[calc(100dvh-var(--topbar-height))] @min-[52rem]:overflow-auto">
      <p className="px-1 pb-2 text-sm font-semibold">
        {head}
        <span className="font-normal text-ink2"> · rush first, then oldest</span>
      </p>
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
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="min-w-[45%] flex-1 truncate text-sm font-semibold">{where}</span>
                  {rush ? <Chip kind="d">Rush</Chip> : null}
                  <Chip kind={chip.tone}>{chip.text}</Chip>
                </span>
                <span className="truncate text-13 text-ink2">{[client, time, d.orders_in_mail > 1 ? `${d.position + 1}/${d.orders_in_mail}` : null].filter(Boolean).join(' · ')}</span>
              </Press>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
