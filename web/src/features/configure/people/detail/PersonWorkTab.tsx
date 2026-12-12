import { useStageName } from '@/domain/company/naming'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { Due } from '@/shared/ui/Chip'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { List, ListItem } from '@/shared/ui/List'
import { SectionHead } from '@/shared/ui/PageHead'
import { SkeletonValue } from '@/shared/ui/Skeleton'
import { AVAIL } from '@/data/people'
import type { Person } from '@/data/types'
import { inArrivalOrder, stillToDo, type DayLoad } from '@/domain/orders/dayLoad'
import { addressOf } from '@/domain/orders/orders'
import type { StageWork } from '@/domain/quality/quality'
import { labelOf } from '@/shared/lib/format'
import { Note } from '@/shared/ui/Layout'
import { useVariant } from '@/shared/lib/appearance'

export function PersonWorkTab({
  person,
  work,
  t,
  withheld,
  loading,
  rangeLabel,
  covered,
  onStages,
  onBudgetHelp,
  onOpenOrder,
}: {
  person: Person
  work: DayLoad
  t: StageWork | null
  withheld: string | null
  loading: boolean
  rangeLabel: string
  covered: boolean
  onStages: () => void
  onBudgetHelp: () => void
  onOpenOrder: (orderId: string) => void
}) {
  const stageName = useStageName()
  const reference = useVariant() === 'reference'
  if (withheld)
    return (
      <Card padded top={16}>
        <Note margin={0}>{withheld}</Note>
      </Card>
    )
  const [head, ...queue] = inArrivalOrder(work.items.filter((i) => !i.fin))
  const value = (v: string | number) => (loading ? <SkeletonValue className="w-16" /> : v)

  return (
    <>
      <Card outline padded top={16}>
        <Label>On the desk now</Label>
        {head ? (
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="text-lg font-semibold wrap-anywhere">{addressOf(head.o)}</p>
              <p className="text-13 text-ink2">
                {head.o.id} · {head.o.cl} · {stageName(head.stage)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Due at={head.o.due} zone="ET" />
              <Btn variant="outline" size="sm" onClick={() => onOpenOrder(head.o.id)}>
                Look at the order
              </Btn>
            </div>
          </div>
        ) : (
          <Note margin="8px 0 0">
            {person.avail !== 'ok' ? `Nothing on the desk. ${labelOf(AVAIL, person.avail)[0]} today, so the engine passes them over.` : 'Nothing on the desk now.'}
          </Note>
        )}
      </Card>

      <Kpis style={{ marginTop: 16 }}>
        <Kpi title="Finished today" value={`${work.done} of ${work.cap}`} detail={`${work.given} given today`} hint="Their day, stage by stage" onClick={onStages} />
        <Kpi title="Still to do" value={stillToDo(work)} detail={work.carried ? `${work.carried} ${reference ? 'pending from previous days' : 'carried in from earlier days'}` : reference ? 'none from before' : 'nothing carried in'} />
        {covered ? null : (
          <>
            <Kpi title="Finished in the period" value={value(t ? t.c : '—')} detail={rangeLabel} />
            <Kpi
              title="Inside the stage time"
              value={value(t ? `${t.onBudget}%` : '—')}
              tone={t && t.vsPeers < -5 ? 'warn' : undefined}
              detail={t ? `${t.over} of ${t.c} ran over · peers ${t.expected}%` : 'no history in range'}
              hint="What this is measured against"
              onClick={onBudgetHelp}
            />
          </>
        )}
      </Kpis>

      <SectionHead action={<span className="text-13">Due times in ET</span>}>Next in the queue</SectionHead>
      {queue.length ? (
        <List>
          {queue.map((i, idx) => (
            <ListItem
              key={`${i.o.id}-${i.stage}-${idx}`}
              title={addressOf(i.o)}
              detail={`${i.o.id} · ${i.o.cl} · ${stageName(i.stage)}`}
              right={<Due at={i.o.due} zone="ET" bare />}
              onClick={() => onOpenOrder(i.o.id)}
            />
          ))}
        </List>
      ) : (
        <Note>{head ? 'Nothing waits behind the order on the desk.' : 'Nothing waiting in the queue.'}</Note>
      )}
    </>
  )
}
