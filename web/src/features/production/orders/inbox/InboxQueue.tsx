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
        <span className="block text-13 font-normal text-ink2">Rush first, then oldest</span>
      </p>
      <ul className="flex gap-2 overflow-x-auto pb-2 @min-[52rem]:flex-col @min-[52rem]:overflow-visible">
        {drafts.map((d) => {
          const chip = chipOf(d)
          const where = placeOf(d) ?? d.message.subject ?? 'No address read'
          const client = d.client_id ? names.client(d.client_id) : (d.message.from_name ?? d.message.from_address)
          const time = `${fmtTime(whenOf(d.message.received_at, server))} ${TZ}`
          const rush = d.tier === 'rush'
          const batch = batchOf(d)
          return (
            <li key={d.id} className="w-60 flex-none @min-[52rem]:w-auto">
              <Press
                label={[where, client, batch, time, rush ? 'Rush' : null, chip.text].filter(Boolean).join(', ')}
                aria-current={d.id === current || undefined}
                onClick={() => onPick(d.id)}
                className={cn('flex w-full flex-col items-start gap-1 rounded-card p-3 text-left hover:bg-surface2', d.id === current && 'bg-accent-soft hover:bg-accent-soft')}
              >
                <span className="text-15 font-semibold break-words">{where}</span>
                <span className="text-13 text-ink2">
                  {client} · {time}
                </span>
                {batch ? <span className="text-13 text-ink2">{batch}</span> : null}
                <span className="flex flex-wrap gap-1.5">
                  {rush ? <Chip kind="d">Rush</Chip> : null}
                  <Chip kind={chip.tone}>{chip.text}</Chip>
                </span>
              </Press>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
