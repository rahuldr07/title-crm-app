import { useStageName } from '@/domain/company/naming'
import { List, ListItem } from '@/shared/ui/List'
import { whoName } from '@/domain/people/roster'
import type { AssignAllPlan } from './orderDetail'
import { Note } from '@/shared/ui/Layout'

export function AssignAllPreview({ orderId, plan }: { orderId: string; plan: AssignAllPlan }) {
  const { open, preview, load, applied } = plan
  const stageName = useStageName()
  return (
    <>
      <Note size="body">
        {open.length} stage{open.length === 1 ? '' : 's'} on <b className="font-mono tabular-nums">{orderId}</b>{' '}
        {open.length === 1 ? 'has' : 'have'} nobody on {open.length === 1 ? 'it' : 'them'}.
      </Note>
      <List>
        {preview.map(({ stage, person }) => (
          <ListItem
            key={stage}
            icon={<span className="text-base">○</span>}
            title={stageName(stage)}
            detail={
              person ? (
                <>
                  {`${person.n} — emptiest of the eligible at ${load[person.id] ?? 0}/${person.cap}`}
                  {(load[person.id] ?? 0) >= person.cap ? <span className="text-warning-strong"> · takes them over their target</span> : null}
                </>
              ) : (
                <span className="text-destructive-strong">nobody eligible</span>
              )
            }
          />
        ))}
      </List>
      <Note top={12}>
        These names come from the rules the automatic pass runs, as those rules stand right now:{' '}
        {applied.join(' · ')}. One switched off under Assignment → Rules is off here too. The
        daily target is the one this screen does not hold you to — the load beside each name is
        today’s automatic deal, and assigning by hand is how you go past it.
      </Note>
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
