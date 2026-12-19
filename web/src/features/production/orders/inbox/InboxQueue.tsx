import type { WireDraft } from '@/domain/intake/intake.api'
import { batchOf, chipOf, placeOf, type Names } from '@/domain/intake/takeIn'
import { cn } from '@/shared/lib/cn'
import { TZ, fmtTime } from '@/shared/lib/format'
import { Press } from '@/shared/ui/Button'
import { Glyph } from '@/shared/ui/IntentIcon'
import { Chip } from '@/shared/ui/Chip'
import { whenOf } from './draftText'

export function InboxQueue({
  drafts,
  current,
  shown,
  onPick,
  names,
  server,
  id,
  hidden,
}: {
  drafts: readonly WireDraft[]
  current: string | null
  shown: boolean
  onPick: (id: string) => void
  names: Names
  server: boolean
  id: string
  hidden: boolean
}) {
  return (
    <nav id={id} hidden={hidden} aria-label="Emails" className="mb-(--stack) min-w-0">
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-3">
        {drafts.map((d) => {
          const chip = chipOf(d)
          const where = placeOf(d) ?? d.message.subject ?? 'No address read'
          const client = d.client_id ? names.client(d.client_id) : (d.message.from_name ?? d.message.from_address)
          const time = `${fmtTime(whenOf(d.message.received_at, server))} ${TZ}`
          const rush = d.tier === 'rush'
          const open = d.id === current && shown
          const batch = batchOf(d)
          return (
            <li key={d.id} className="min-w-0">
              <Press
                label={[where, client, batch, time, rush ? 'Rush' : null, chip.text].filter(Boolean).join(', ')}
                aria-current={d.id === current || undefined}
                aria-expanded={open}
                onClick={() => onPick(d.id)}
                className={cn('flex h-full w-full flex-col items-start gap-1 rounded-card border border-border bg-card px-3 pt-3 text-left hover:border-primary', open && 'border-primary bg-accent-soft')}
              >
                <span className="text-sm font-semibold break-words">{where}</span>
                <span className="text-13 text-ink2">
                  {[client, time, d.orders_in_mail > 1 ? `${d.position + 1}/${d.orders_in_mail}` : null].filter(Boolean).join(' · ')}
                </span>
                <span className="flex flex-wrap gap-1.5">
                  {rush ? <Chip kind="d">Rush</Chip> : null}
                  <Chip kind={chip.tone}>{chip.text}</Chip>
                </span>
                <span aria-hidden="true" className="mt-auto flex w-full items-center justify-between border-t border-border py-2 text-13 font-medium text-primary">
                  {open ? 'Hide details' : 'Show details'}
                  <span className={cn('inline-flex transition-transform duration-(--duration-turn)', open && 'rotate-180')}>
                    <Glyph>
                      <path d="M4 6l4 4 4-4" />
                    </Glyph>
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
