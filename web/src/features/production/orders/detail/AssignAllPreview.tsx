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
        {open.length} stage{open.length === 1 ? '' : 's'} on <b className="font-mono tabular-nums">{orderId}</b>{' '}
        {open.length === 1 ? 'has' : 'have'} nobody on {open.length === 1 ? 'it' : 'them'}. Each goes to the eligible person with the most room.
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
          The daily target rule keeps anyone from going past their target. {over.length === 1 ? `${whoName(over[0]?.personId ?? '')} would` : `${over.length} of these people would`} go over it, so write why to go ahead, or assign {over.length === 1 ? 'that stage' : 'those stages'} by hand.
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
