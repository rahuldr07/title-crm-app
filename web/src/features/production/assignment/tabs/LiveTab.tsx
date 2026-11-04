import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { focusSection } from '@/shared/ui/focus'
import { useUi } from '@/shared/ui/UiProvider'
import { ASSIGN_STAGES } from '@/data/org'
import { whoName } from '@/domain/people/roster'
import { fmtHour12, TZ } from '@/shared/lib/format'

const hour12 = (hr: number) => `${fmtHour12(hr)} ${TZ}`
import { RULE_KIND } from '@/domain/assignment/ruleText'
import { assigneeOn, pipelineToday } from '@/domain/orders/orders'
import type { AssignmentBoard } from '@/domain/assignment/engine'
import type { Arrival } from '@/domain/assignment/day'
import type { Rule } from '@/data/types'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Inline, Note } from '@/shared/ui/Layout'
import { arrivalRows } from '@/features/production/assignment/arrivals'
import { Banner } from '@/shared/ui/Banner'
import { Zone } from '@/shared/ui/Zone'

const ARRIVALS = 'as-arrivals'
const focusArrivals = () => focusSection(ARRIVALS)

export function LiveTab({
  board,
  rules,
  onTab,
}: {
  board: AssignmentBoard
  rules: Rule[]
  onTab: (t: 'Exceptions' | 'Rules') => void
}) {
  const navigate = useGo()
  const { openModal, closeModal } = useUi()
  const stageName = useStageName()
  const [hour, setHour] = useState<number | null>(null)

  const { run } = board
  const { orders, placed, open } = pipelineToday()
  const total = orders.length * ASSIGN_STAGES.length
  const peak = Math.max(...run.hourly.map((x) => x.n), 1)

  const rows: DataRow[] = arrivalRows(orders, hour).map(({ o, who: stages }) => ({
    id: o.id,
    onClick: () => showTrace(o),
    c: [
      { v: o.id, mono: true, s: o.cl },
      { raw: <span className="font-mono tabular-nums">{fmtHour12(o.hr)} <Zone z={TZ} /></span>, sort: o.hr },
      { v: o.pr },
      { v: o.st, mono: true },
      ...stages.map(([, who]) => ({
        sort: who ? whoName(who) : undefined,
        raw: who ? (
          <Inline gap={6}>
            <Avatar
              small
              name={whoName(who)}
              title={`Open ${whoName(who)}`}
              onClick={() => navigate({ to: '/staff/$personId', params: { personId: who } })}
            />
            <span className="text-13">{whoName(who).split(' ')[0]}</span>
          </Inline>
        ) : (
          <span className="text-13" title="Nobody placed yet — it waits in Exceptions">— unplaced</span>
        ),
      })),
    ],
  }))

  const showTrace = (o: Arrival) => {
    const per = new Map(run.assigns.filter((a) => a.o.id === o.id).map((a) => [a.stage, a]))

    openModal({
      title: `How ${o.id} was assigned`,
      body: (
        <>
          <Note bottom={15}>
            {o.cl} · {o.pr} · {o.st} · arrived {hour12(o.hr)}. Each stage was decided independently, in
            order.
          </Note>
          {ASSIGN_STAGES.map((s) => {
            const a = per.get(s)
            const e = run.exc.find((x) => x.o.id === o.id && x.stage === s)
            const steps = a?.trace ?? e?.trace ?? []
            const who = assigneeOn(o.id, s)
            return (
              <Card key={s} bottom={11}>
                <CardHead
                  title={<h2 className="text-sm m-0">{stageName(s)}</h2>}
                  actions={
                    who ? (
                      <Inline gap={8}>
                        <Avatar small name={whoName(who)} />
                        <b className="text-13">{whoName(who)}</b>
                      </Inline>
                    ) : (
                      <Chip kind="d">Not placed</Chip>
                    )
                  }
                />
                <CardBody>
                  {steps.map((tr, i) => {
                    const rule = rules.find((r) => r.id === tr.r)
                    return (
                      <div key={`${tr.r}-${i}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 py-1 text-13">
                        <span>
                          <Chip kind={rule ? RULE_KIND[rule.k][1] : 'n'}>{rule?.n ?? 'Rule'}</Chip> {tr.note}
                        </span>
                        <span className="font-mono tabular-nums tf-muted text-13">{tr.left} left</span>
                      </div>
                    )
                  })}
                  {e ? (
                    <Banner tone={who ? 'success' : 'danger'} className="mt-2 mb-0">
                      {e.t}
                      {who ? ` The rules held it; ${whoName(who)} was assigned by hand.` : null}
                    </Banner>
                  ) : null}
                </CardBody>
              </Card>
            )
          })}
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Close
          </Btn>
          <Btn
            onClick={() => {
              closeModal()
              onTab('Rules')
            }}
          >
            Open rules
          </Btn>
        </>
      ),
    })
  }

  const counts = run.hourly.map((x) => x.n).filter(Boolean)
  const pace = counts.length ? `Between ${Math.min(...counts)} and ${Math.max(...counts)} an hour. ` : ''

  return (
    <>
      <Banner
        tone="info"
        title={`Assigning as orders arrive — ${orders.length} so far today`}
        action={
          <>
            <Chip kind="v">Running</Chip>
            <Btn variant="outline" size="sm" onClick={() => onTab('Rules')}>
              Rules
            </Btn>
          </>
        }
      >
        {pace}Each one is placed across all {ASSIGN_STAGES.length} stages the moment it lands, so nothing waits for a
        person to start a batch.
        <div className="mt-1 text-13">Exceptions collect in their own queue rather than holding up the rest.</div>
      </Banner>

      <Kpis>
        <Kpi
          title="Arrived today"
          value={orders.length}
          detail={`across ${run.hourly.length} hours`}
          icon="inbox"
          hint="Every arrival, hour filter cleared"
          onClick={() => {
            setHour(null)
            focusArrivals()
          }}
        />
        <Kpi
          title="Placed"
          value={placed}
          valueTone="ok"
          detail={`of ${total} stages`}
          icon="check"
          hint="Where each stage went"
          onClick={focusArrivals}
        />
        <Kpi
          title="Exceptions"
          value={open}
          tone={open ? 'bad' : undefined}
          detail={open ? 'waiting on a person' : 'none'}
          detailTone={open ? 'bad' : 'ok'}
          icon="alert"
          hint="What could not be placed"
          onClick={() => onTab('Exceptions')}
        />
        <Kpi
          title="Self-review avoided"
          value={run.avoided}
          detail="rule working silently"
          detailTone="ok"
          icon="shield"
          hint="The rule that did this"
          onClick={() => onTab('Rules')}
        />
      </Kpis>

      <SectionHead id={ARRIVALS}>Arrivals by hour, {TZ} — click to filter</SectionHead>
      <Card padded>
        <div className="flex h-44 items-stretch gap-1.5 overflow-x-auto">
          {run.hourly.map((h) => {
            const on = hour === h.hr
            return (
              <Press
                className="flex min-w-9 flex-1 flex-col items-center justify-end gap-1 rounded-md border-0 bg-transparent p-0 cursor-pointer"
                key={h.hr}
                aria-pressed={on}
                label={`${h.n} orders at ${hour12(h.hr)}`}
                title={`${h.n} orders at ${hour12(h.hr)}`}
                onClick={() => setHour(on ? null : h.hr)}
              >
                <span className="font-mono tabular-nums text-xs">{h.n}</span>
                <span className="flex w-full flex-1 items-end">
                  <span
                    className={`w-full rounded-t-md ${on ? 'bg-primary-active' : 'bg-primary'} ${hour !== null && !on ? 'opacity-35' : ''}`}
                    style={{ height: `${(h.n / peak) * 100}%` }}
                  />
                </span>
                <span className="font-mono tabular-nums text-xs">{h.hr}:00</span>
              </Press>
            )
          })}
        </div>
      </Card>

      <SectionHead>
        {hour ? `Orders that arrived at ${hour12(hour)}` : 'Most recent orders'} — click one to see why it went where it
        did
      </SectionHead>
      <DataTable
        numbered
        min={980}
        cols={[
          { l: 'Order', w: 130, f: 0 },
          { l: 'Arrived', w: 100, f: 0 },
          { l: 'Product', w: 90, f: 0 },
          { l: 'State', w: 80, f: 0 },
          ...ASSIGN_STAGES.map((s) => ({ l: stageName(s), w: 96 })),
        ]}
        rows={rows}
        emptyText={
          hour
            ? `No orders arrived at ${hour12(hour)}. Click another hour above, or click this one again to see the most recent orders.`
            : 'No orders have arrived today yet. Each one is placed across every stage the moment it lands, and shows here.'
        }
      />
      <Note top={12}>
        Every row is one order across all five stages. Click it for the rule-by-rule trace of how each name was chosen.
      </Note>
    </>
  )
}
