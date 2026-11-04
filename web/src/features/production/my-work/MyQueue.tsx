import { useMemo, useRef, useState } from 'react'
import { useStageName } from '@/domain/company/naming'
import { useGo } from '@/shared/hooks/useGo'
import { useShortcuts } from '@/shared/hooks/useShortcuts'
import { stepFocus } from '@/shared/ui/focus'
import { Btn } from '@/shared/ui/Button'
import { Due } from '@/shared/ui/Chip'
import { StagePipeline } from '@/shared/ui/FilterBar'
import { stageCounts } from '@/domain/orders/stageCounts'
import { SectionHead } from '@/shared/ui/PageHead'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { fmtDT, fmtHour12 } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { STAGE_STATUS } from '@/domain/assignment/sla'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { queueRows } from './myDay'

export function MyQueue({ open, done }: { open: DayLoad['items']; done: number }) {
  const navigate = useGo()
  const stageName = useStageName()
  const queue = useRef<HTMLElement>(null)
  const step = (by: 1 | -1) => stepFocus(queue.current, 'tbody > [tabindex="0"]', by)
  useShortcuts({ j: () => step(1), k: () => step(-1) })
  const [chosen, setChosen] = useState<string[]>([])
  const counts = useMemo(() => stageCounts(open.map((i) => ({ ...i.o, stt: STAGE_STATUS[i.stage] ?? i.o.stt })), () => true), [open])
  const shown = chosen.length ? open.filter((i) => chosen.includes(STAGE_STATUS[i.stage] ?? i.o.stt)) : open
  const rows: DataRow[] = queueRows(shown).map(({ id, o, stage, hr, checkpoint: cp, due, sent }) => {
    const openOrder = () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })
    return {
      id,
      onClick: openOrder,
      c: [
        { v: o.id, mono: true, s: <>arrived {fmtHour12(hr)} <Zone z="ET" /></> },
        { v: o.cl, s: o.pr },
        {
          v: stageName(stage),
          s: cp?.behind ? 'past your checkpoint' : cp ? <>by {fmtDT(cp.at)} <Zone z="ET" /></> : null,
          bad: !!cp?.behind,
        },
        {
          raw: (
            <div className="text-13">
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
    <section ref={queue}>
      <SectionHead id="mwQueue">
        {open.length ? `Your queue — ${open.length} to do` : 'Your queue is clear'}
      </SectionHead>
      <DataTable
        noun="stages"
        features={{ select: rows.length > 1, menu: rows.length > 1 }}
        paged={rows.length > 25}
        mobile="cards"
        density="compact"
        pipeline={
          open.length > 1 ? (
            <StagePipeline
              counts={counts}
              chosen={chosen}
              onToggle={(code) => setChosen((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]))}
              onClear={() => setChosen([])}
            />
          ) : undefined
        }
        numbered
        min={964}
        cols={[
          { l: 'Order', w: 150, f: 0, card: 'primary' },
          { l: 'Client', w: 120, f: 0, hideBelow: 'md' },
          { l: 'Your stage', w: 170, f: 0, card: 'secondary' },
          { l: 'Property', hideBelow: 'sm' },
          { l: 'Due', w: 150, f: 0, card: 'secondary' },
          { l: 'Open', w: 110, f: 0, pin: 'end', sort: false },
        ]}
        rows={rows}
        emptyText={chosen.length ? 'Nothing of yours is at the stages you picked. Pick another, or press the same stage again to clear it.' : `Everything assigned to you today is done — ${done} stage${done === 1 ? '' : 's'} finished. New work appears here the moment it is assigned to you.`}
      />
      {open.length ? (
        <Note top={10}>
          Ordered by when it arrived. Your checkpoint is your department’s slice of the client’s
          promise — not the client deadline itself, which is later. J and K move between rows, Enter opens one.
        </Note>
      ) : null}
    </section>
  )
}
