import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { stageOfStatus } from '@/domain/orders/orderMoves'
import { workingStage } from '@/domain/orders/orders.map'
import { accountName } from '@/domain/people/accountName'
import { useStaff } from '@/domain/people/roster'
import { wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { istClock } from '@/shared/lib/ist'
import { WorkButton } from '@/shared/ui/WorkButton'
import { Zone } from '@/shared/ui/Zone'

export function WorkingLine({ o }: { o: Order }) {
  const { account } = useSession()
  const staff = useStaff()
  const srv = o.srv
  if (!srv) return null
  const me = account?.account_id
  const marked = workingStage(o)
  const current = srv.stages.find((s) => s.stage === stageOfStatus(srv.code))
  const mine = current?.assignee != null && current.assignee === me
  if (!marked && !mine) return null
  const who = marked?.assignee === me ? 'You' : (marked?.assigneeName ?? accountName(marked?.assignee, staff, { accountId: me, name: account?.name }, 'The stage holder'))
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm" role="status">
      {marked?.workingSince ? (
        <span>
          <b>{who}</b> {who === 'You' ? 'are' : 'is'} working on {marked.name} since {istClock(marked.workingSince)} <Zone z="IST" />
          {who === 'You' ? null : <span className="font-mono tabular-nums"> · {spanText(wallNow().getTime() - marked.workingSince.getTime())}</span>}
        </span>
      ) : (
        <span>Nobody has started {current?.name ?? 'this stage'} yet.</span>
      )}
      {mine && current ? <WorkButton order={o} stage={current.stage} /> : null}
    </div>
  )
}
