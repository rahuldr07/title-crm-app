import { useStageName } from '@/domain/company/naming'
import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Avatar } from '@/shared/ui/Avatar'
import { Btn, Press } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SettingsSection } from '@/shared/ui/SettingsLayout'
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
      { v: o.id, id: true, s: o.cl },
      { raw: <span className="tabular-nums whitespace-nowrap">{fmtHour12(o.hr)}</span>, sort: o.hr },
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
              onClick={() => navigate({ to: '/people/$personId', params: { personId: who } })}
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
              <Card key={s} bottom="var(--space-3)">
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

  return (
    <>
      <Kpis>
        <Kpi
          title="Arrived today"
          value={orders.length}
          detail={counts.length ? `${Math.min(...counts)}–${Math.max(...counts)} an hour` : 'none yet'}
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

      <SettingsSection id={ARRIVALS} title={`Arrivals by hour, ${TZ}`} sub="Choose an hour to filter the orders below.">
      <Card padded>
        <div className="flex h-30 items-stretch gap-1.5 overflow-x-auto">
          {run.hourly.map((h) => {
            const on = hour === h.hr
            return (
              <Press
                className="flex min-w-11 flex-1 flex-col items-center justify-end gap-1 rounded-ctl border-0 bg-transparent p-0 cursor-pointer"
                key={h.hr}
                aria-pressed={on}
                label={`${h.n} orders at ${hour12(h.hr)}`}
                title={`${h.n} orders at ${hour12(h.hr)}`}
                onClick={() => setHour(on ? null : h.hr)}
              >
                <span className="font-mono tabular-nums text-xs">{h.n}</span>
                <span className="flex w-full flex-1 items-end">
                  <span
                    className={`w-full rounded-t-xs ${on ? 'bg-[color-mix(in_oklab,var(--primary),var(--foreground)_20%)]' : 'bg-primary'} ${hour !== null && !on ? 'opacity-35' : ''}`}
                    style={{ height: `${(h.n / peak) * 100}%` }}
                  />
                </span>
                <span className="font-mono tabular-nums text-xs whitespace-nowrap">{fmtHour12(h.hr).replace(':00 ', '')}</span>
              </Press>
            )
          })}
        </div>
      </Card>
      </SettingsSection>

      <SettingsSection title={hour ? `Arrived at ${hour12(hour)}` : 'Most recent orders'}>
      <DataTable
        min={980}
        mobile="cards"
        cols={[
          { l: 'Order', w: 120, f: 0, card: 'primary' },
          { l: `Arrived (${TZ})`, w: 110, f: 0, card: 'secondary' },
          { l: 'Product', w: 80, f: 0 },
          { l: 'State', w: 60, f: 0 },
          ...ASSIGN_STAGES.map((s) => ({ l: stageName(s), w: 96, card: 'secondary' as const })),
        ]}
        rows={rows}
        emptyText={
          hour
            ? `No orders arrived at ${hour12(hour)}. Pick another hour, or this one again to clear it.`
            : 'No orders have arrived today yet.'
        }
      />
      </SettingsSection>
    </>
  )
}
