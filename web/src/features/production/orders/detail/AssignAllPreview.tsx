import { useStageName } from '@/domain/company/naming'
import { List, ListItem } from '@/shared/ui/List'
import { whoName } from '@/domain/people/roster'
import type { Breach } from '@/domain/orders/orderWrites'
import type { AssignAllPlan } from './orderDetail'
import { Note } from '@/shared/ui/Layout'

export function AssignAllPreview({ orderId, plan, over }: { orderId: string; plan: AssignAllPlan; over: readonly Breach[] }) {
  const { open, preview, load, applied } = plan
  const stageName = useStageName()
  const past = new Set(over.map((b) => b.stage))
  return (
    <>
      <Note size="body">
        {open.length} open on <b className="font-mono tabular-nums">{orderId}</b>, each to the eligible person with the most room.
      </Note>
      <List>
        {preview.map(({ stage, person }) => (
          <ListItem
            key={stage}
            title={stageName(stage)}
            detail={person ? person.n : <span className="text-destructive-strong">Nobody eligible</span>}
            right={
              person ? (
                <span className={past.has(stage) ? 'text-warning-strong' : undefined}>
                  <span className="font-mono tabular-nums">
                    {load[person.id] ?? 0}/{person.cap}
                  </span>
                  {past.has(stage) ? ' · this puts them over' : ''}
                </span>
              ) : null
            }
          />
        ))}
      </List>
      {over.length ? (
        <Note top={12} size="body">
          {over.length === 1 ? `${whoName(over[0]?.personId ?? '')} goes` : `${over.length} people go`} past the daily target. Write why, or assign by hand.
        </Note>
      ) : null}
      <Note top={12}>Picked by: {applied.length ? applied.join(' · ') : 'no rule but the department'}.</Note>
    </>
  )
}

export function SelfReviewNote({ who, paired, stage }: { who: string; paired: string; stage: string }) {
  const stageName = useStageName()
  return (
    <Note size="body">
      <b>{whoName(who)}</b> did the {stageName(paired)} on this order, and nobody checks their own work.
      Pick someone else from {stageName(stage)}.
    </Note>
  )
}
