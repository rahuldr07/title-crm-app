import { useStageName } from '@/domain/company/naming'
import { BarRow } from '@/shared/ui/Bar'
import { Card, Label } from '@/shared/ui/Card'
import { DataTable } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { SectionHead } from '@/shared/ui/PageHead'
import { Loading, SkeletonText, SkeletonValue } from '@/shared/ui/Skeleton'
import { AVAIL } from '@/data/people'
import { ASSIGN_STAGES } from '@/data/org'
import type { Person } from '@/data/types'
import type { DayLoad } from '@/domain/orders/dayLoad'
import { median } from '@/shared/lib/stats'
import type { StageWork } from '@/domain/quality/quality'
import { fmtHour, labelOf, ratioText } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'

export function PersonWorkTab({
  person,
  work,
  t,
  withheld,
  loading,
  rangeLabel,
  onStages,
  onLate,
  onBudgetHelp,
  onOpenOrder,
}: {
  person: Person
  work: DayLoad
  t: StageWork | null
  withheld: string | null
  loading: boolean
  rangeLabel: string
  onStages: () => void
  onLate: () => void
  onBudgetHelp: () => void
  onOpenOrder: (orderId: string) => void
}) {
  const stageName = useStageName()
  const dayItems = [...work.items].sort((a, b) => a.hr - b.hr)

  return (
    <>
      <Kpis style={{ marginTop: 16 }}>
        <Kpi
          title="Stages today"
          value={work.given}
          detail={`${work.done} done · ${work.given - work.done} open`}
          hint="Their day, stage by stage"
          onClick={onStages}
        />
        {withheld ? null : (
          <>
        <Kpi
          title="Inside budget"
          value={loading ? <SkeletonValue className="w-16" /> : t ? `${t.onBudget}%` : '—'}
          valueTone={t ? (t.vsPeers >= -5 ? 'ok' : 'warn') : undefined}
          tone={t && t.vsPeers < -5 ? 'warn' : undefined}
          detail={loading ? <SkeletonText className="w-4/5" /> : t ? `peers ${t.expected}%` : 'no history in range'}
          hint="What this is measured against"
          onClick={onBudgetHelp}
        />
        <Kpi
          title="Median time used"
          value={loading ? <SkeletonValue className="w-16" /> : t ? ratioText(t.ratio) : '—'}
          detail="of the budget allowed"
          hint="What this is measured against"
          onClick={onBudgetHelp}
        />
        <Kpi
          title="Late orders they overran"
          value={
            loading ? (
              <SkeletonValue className="w-12" />
            ) : (
              <span className={t?.causedLate ? 'text-destructive-strong' : 'text-success-strong'}>{t ? t.causedLate : '—'}</span>
            )
          }
          tone={t?.causedLate ? 'bad' : undefined}
          detail="their stage went over"
          hint="Which orders, and by how much"
          onClick={onLate}
        />
          </>
        )}
      </Kpis>
      {withheld ? (
        <Note top={12}>
          {withheld}
        </Note>
      ) : null}

      {loading || t ? (
        <Card padded top={16}>
          <Label>Time against budget, by department — {rangeLabel}</Label>
          {loading || !t ? (
            <Loading>
              {Array.from({ length: Math.max(person.dep.length, 1) }, (_, i) => (
                <SkeletonText key={i} className="box-content py-2" />
              ))}
            </Loading>
          ) : (
            ASSIGN_STAGES.map((st) => {
              const l = t.stages[st]
              if (!l?.length) return null
              const md = median(l.map((x) => x.ratio))
              const ov = l.filter((x) => x.over).length
              return (
                <BarRow
                  key={st}
                  cols="120px 1fr 200px"
                  padding="7px 0"
                  label={stageName(st)}
                  value={md}
                  max={2}
                  budget={{ value: 1, max: 2 }}
                  tone={md > 1 ? 'warn' : undefined}
                  right={
                    <>
                      {ratioText(md)}{' '}
                      <span className={ov / l.length > 0.3 ? 'text-warning-strong' : ''}>
                        · over on {ov} of {l.length}
                      </span>
                    </>
                  }
                />
              )
            })
          )}
          <Note top={12}>
            Pale bar is the budget, solid is their median. Judged against people doing the same
            stages, not against the whole company.
          </Note>
        </Card>
      ) : null}

      <SectionHead>Today, stage by stage</SectionHead>
      <DataTable
        noun="stages"
        min={800}
        cols={[
          { l: '#', w: 40, f: 0, sort: false },
          { l: 'Arrived', w: 105, f: 0 },
          { l: 'Order', w: 160, f: 0 },
          { l: 'Client', w: 150, f: 0 },
          { l: 'Stage', w: 150, f: 0 },
          { l: 'Status' },
        ]}
        rows={dayItems.map((i, idx) => ({
          id: `${i.o.id}-${i.stage}-${idx}`,
          onClick: () => onOpenOrder(i.o.id),
          c: [
            { v: <span>{idx + 1}</span>, mono: true },
            { v: fmtHour(i.hr), mono: true, sort: i.hr },
            { v: i.o.id, s: i.o.pr, mono: true },
            { raw: <div className="text-13">{i.o.cl}</div>, sort: i.o.cl },
            { raw: <div className="text-13">{stageName(i.stage)}</div>, sort: stageName(i.stage) },
            i.fin ? { v: 'Completed', chip: 'v' as const } : { v: 'On their desk', chip: 'r' as const },
          ],
        }))}
        emptyText={
          person.avail !== 'ok'
            ? `Nothing assigned today. They are ${labelOf(AVAIL, person.avail)[0].toLowerCase()}, so the engine passes them over until they are available again.`
            : 'Nothing assigned today. The engine had work but did not need them — widen their departments with Edit details if they should take more.'
        }
      />
    </>
  )
}
