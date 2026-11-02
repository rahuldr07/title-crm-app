import { useRef } from 'react'
import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { stepFocus } from '@/shared/ui/focus'
import { Btn } from '@/shared/ui/Button'
import { Due } from '@/shared/ui/Chip'
import { SectionHead } from '@/shared/ui/PageHead'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { fmtDT, fmtHour, TZ } from '@/shared/lib/format'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { queueRows } from './myDay'

export function MyQueue({ open, done }: { open: DayLoad['items']; done: number }) {
  const navigate = useGo()
  const stageName = useStageName()
  const queue = useRef<HTMLElement>(null)
  const step = (by: 1 | -1) => stepFocus(queue.current, '[role="rowgroup"] > [tabindex="0"]', by)
  useShortcuts({ j: () => step(1), k: () => step(-1) })
  const rows: DataRow[] = queueRows(open).map(({ id, o, stage, hr, checkpoint: cp, due, sent }) => {
    const openOrder = () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })
    return {
      id,
      onClick: openOrder,
      c: [
        { v: o.id, mono: true, s: `arrived ${fmtHour(hr)}` },
        { v: o.cl, s: o.pr },
        {
          v: stageName(stage),
          s: cp?.behind ? 'past your checkpoint' : cp ? `by ${fmtDT(cp.at)} ${TZ}` : null,
          bad: !!cp?.behind,
        },
        {
          raw: (
            <div className="v text-small">
              {o.co ? `${o.co}, ${o.st}` : '—'}
            </div>
          ),
          sort: o.co ? `${o.co}, ${o.st}` : undefined,
        },
        { raw: <Due at={due} sent={sent} zone="ET" />, sort: +due },
        {
          raw: (
            <Btn variant="outline" size="sm" className="max-[821px]:min-h-11" onClick={openOrder}>
              Open
            </Btn>
          ),
        },
      ],
    }
  })
  return (
    <section className="mw-queue" ref={queue}>
      <SectionHead id="mwQueue">
        {open.length ? `Your queue — ${open.length} to do` : 'Your queue is clear'}
      </SectionHead>
      <DataTable
        noun="stages"
        density="compact"
        numbered
        min={964}
        cols={[
          { l: 'Order', w: 150, f: 0 },
          { l: 'Client', w: 120, f: 0 },
          { l: 'Your stage', w: 170, f: 0 },
          { l: 'Property' },
          { l: 'Due', w: 150, f: 0 },
          { l: '', w: 110, f: 0 },
        ]}
        rows={rows}
        emptyText={`Everything assigned to you today is done — ${done} stage${done === 1 ? '' : 's'} finished. New work appears here the moment it is assigned to you.`}
      />
      {open.length ? (
        <Note top={10}>
          Ordered by when it arrived. Your checkpoint is your department’s slice of the client’s
          promise — not the client deadline itself, which is later.
        </Note>
      ) : null}
    </section>
  )
}
