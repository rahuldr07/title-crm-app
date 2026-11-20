import { useStageName } from '@/domain/company/naming'
import type { AssignAllPlan } from '@/domain/assignment/assignAll'
import type { Breach } from '@/domain/orders/orderWrites'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'

const roomWord = (load: number, cap: number): string => {
  const after = load + 1
  return after > cap ? `${load} of ${cap} · would be ${after}, over by ${after - cap}` : after === cap ? `${load} of ${cap} · reaches target` : `${load} of ${cap} · room for ${cap - load}`
}

export function AssignAllList({ orderId, plan, over }: { orderId: string; plan: AssignAllPlan; over: readonly Breach[] }) {
  const stageName = useStageName()
  const past = new Set(over.map((b) => b.stage))
  return (
    <>
      <Note size="body">
        {plan.open.length} stage{plan.open.length === 1 ? '' : 's'} on <b className="font-semibold tabular-nums">{orderId}</b>, each to the eligible person with the most room today.
      </Note>
      <List>
        {plan.preview.map(({ stage, person }) => (
          <ListItem
            key={stage}
            title={stageName(stage)}
            detail={person ? person.n : <span className="text-danger-text">Nobody eligible</span>}
            right={person ? <span className={`tabular-nums ${past.has(stage) ? 'text-warning-text' : ''}`}>{roomWord(plan.load[person.id] ?? 0, person.cap)}</span> : null}
          />
        ))}
      </List>
    </>
  )
}
