import type { AskKind } from './myTime'
import { useState } from 'react'
import { useCappedList } from '@/shared/hooks/useCappedList'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { SectionHead } from '@/shared/ui/PageHead'
import { RequestCard } from '@/shared/ui/RequestCard'
import { ShowAll } from '@/shared/ui/ShowAll'
import type { MyRequest } from './requestRows'
import { useVariant } from '@/shared/lib/appearance'

const QUICK: [AskKind, string][] = [['leave', 'Casual leave'], ['swap', 'Shift swap'], ['ot', 'Overtime'], ['fix', 'Attendance correction']]

export function MyRequests({ rows, reviewer, onAsk }: { rows: readonly MyRequest[]; reviewer?: string | undefined; onAsk?: (kind: AskKind) => void }) {
  const reference = useVariant() === 'reference'
  const kindOf = (kind: string) => (reference ? kind : kind.replace('Attendance correction', 'Punch correction'))
  const [order, setOrder] = useState(() => rows.map((r) => r.id))
  const fresh = rows.filter((r) => !order.includes(r.id)).map((r) => r.id)
  if (fresh.length) setOrder([...fresh, ...order])
  const list = useCappedList(
    [...rows].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)),
    { cap: 6, keyOf: (r) => r.id },
  )
  return (
    <section aria-labelledby="my-requests">
      <SectionHead id="my-requests" action={reviewer ? <span className="text-13 text-ink2">Request reviewer: {reviewer}</span> : undefined}>
        My requests
      </SectionHead>
      {onAsk ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {QUICK.map(([k, l]) => (
            <Btn key={k} size="sm" variant="outline" onClick={() => onAsk(k)}>
              {kindOf(l)}
            </Btn>
          ))}
        </div>
      ) : null}
      {rows.length ? (
        <div className="grid gap-2">
          {list.shown.map((r) => (
            <RequestCard
              key={r.id}
              kind={kindOf(r.kind)}
              status={r.status}
              fact={r.fact}
              action={
                r.withdraw ? (
                  <Btn size="sm" variant="outline" aria-label={`${r.status.kind === 'r' ? 'Cancel' : 'Withdraw'} ${kindOf(r.kind)}, ${r.fact}`} onClick={r.withdraw}>
                    {r.status.kind === 'r' ? 'Cancel request' : 'Withdraw'}
                  </Btn>
                ) : undefined
              }
            />
          ))}
          <ShowAll list={list} noun="requests" />
        </div>
      ) : (
        <Card>
          <Empty>Nothing asked for yet. Anything you ask for shows here with its decision.</Empty>
        </Card>
      )}
    </section>
  )
}
