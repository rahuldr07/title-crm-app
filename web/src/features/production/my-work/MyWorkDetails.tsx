import { useStageName } from '@/domain/company/naming'
import { List, ListItem } from '@/shared/ui/List'
import type { DayLoad } from '@/domain/orders/dayLoad'
import type { OrderPlan } from '@/domain/assignment/sla'
import type { Person } from '@/data/types'
import { fmtHour12 } from '@/shared/lib/format'
import { Zone } from '@/shared/ui/Zone'
import { Note } from '@/shared/ui/Layout'

type WorkItem = DayLoad['items'][number]

export function FinishedTodayDetail({ finished, pct }: { finished: WorkItem[]; pct: number }) {
  const stageName = useStageName()
  return (
    <>
      {finished.length ? (
        <List>
          {finished.map((x, i) => (
            <ListItem
              key={`${x.o.id}-${x.stage}-${i}`}
              icon={<span className="text-success-strong">✓</span>}
              title={`${x.o.id} · ${stageName(x.stage)}`}
              detail={`${x.o.cl} · ${x.o.pr}`}
              right={<span className="font-mono tabular-nums text-muted-foreground">from {fmtHour12(x.hr)} <Zone z="ET" /></span>}
            />
          ))}
        </List>
      ) : (
        <Note size="body" margin={0}>
          Nothing finished yet today.
        </Note>
      )}
      <Note top={12}>
        {`${pct}% of what was placed with you. The rest is still on your desk rather than lost.`}
      </Note>
    </>
  )
}

export function PastCheckpointDetail({ risky }: { risky: { i: WorkItem; p: OrderPlan }[] }) {
  const stageName = useStageName()
  return (
    <>
      {risky.length ? (
        <List>
          {risky.map((x, i) => (
            <ListItem
              key={`${x.i.o.id}-${x.i.stage}-${i}`}
              icon={<span className={x.p.doomed ? 'text-destructive-strong' : 'text-muted-foreground'}>{x.p.doomed ? '⚑' : '◷'}</span>}
              title={x.i.o.id}
              detail={`${x.i.o.cl} · ${x.i.o.pr} · ${stageName(x.i.stage)}${
                x.p.short > 0 ? ` · short ${x.p.short}h` : ''
              }`}
              right={
                <span className={x.p.doomed ? 'text-destructive-strong' : 'text-muted-foreground'}>
                  {x.p.doomed ? 'cannot land' : 'still recoverable'}
                </span>
              }
            />
          ))}
        </List>
      ) : (
        <Note size="body" margin={0}>
          Nothing on your desk is past a checkpoint.
        </Note>
      )}
      <Note top={12}>
        These are <b>internal</b> checkpoints, not the client promise. Being past one is a warning
        while there is still time to act — which is the whole point of having them.
      </Note>
    </>
  )
}

export function DaySizingDetail({ me, day }: { me: Person; day: DayLoad }) {
  const stageName = useStageName()
  return (
    <>
      <List>
        <ListItem
          title="Your target"
          detail={`set on your record — ${me.dep.map(stageName).join(', ') || 'no department'}`}
          right={<span className="font-mono tabular-nums">{day.cap} stages</span>}
        />
        <ListItem
          title="Carried in"
          detail="still open from earlier days, and counted against today"
          right={<span className="font-mono tabular-nums">{day.carried}</span>}
        />
        <ListItem
          title="Given to you today"
          detail={`${day.done} done, ${day.given - day.done} still open — by the run or by hand`}
          right={<span className="font-mono tabular-nums">{day.given}</span>}
        />
        <ListItem
          title="Room left"
          detail="what the run will still place with you"
          right={<span className={`font-mono tabular-nums ${day.room ? 'text-success-strong' : 'text-destructive-strong'}`}>{day.room}</span>}
        />
      </List>
      <Note top={12}>
        {
          'The target is a limit the assignment run respects, not a quota you are measured against. When everyone is full, work waits as an exception rather than being pushed onto someone who cannot take it.'
        }
      </Note>
    </>
  )
}
