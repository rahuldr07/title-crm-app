import { useEffect, useState } from 'react'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { workChoice } from '@/domain/orders/orderMoves'
import { useOrderWrites } from '@/domain/orders/useOrdersServer'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { Btn } from './Button'
import { Fault } from './Fault'

const TICK_MS = 30_000

export function WorkButton({ order, stage }: { order: Order; stage: string }) {
  const { account } = useSession()
  const writes = useOrderWrites()
  const [busy, setBusy] = useState(false)
  const [fault, refuse] = useRefusal()
  const [, tick] = useState(0)
  const choice = workChoice(order, stage, account?.account_id ?? null)

  useEffect(() => {
    if (!choice.since) return undefined
    const timer = setInterval(() => tick((n) => n + 1), TICK_MS)
    return () => clearInterval(timer)
  }, [choice.since])

  const run = (write: typeof writes.start) => {
    setBusy(true)
    void write(order, stage).then((done) => {
      setBusy(false)
      refuse(done.failure?.message ?? null)
    })
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      {choice.since ? (
        <Btn variant="outline" size="sm" busy={busy} aria-label={`Pause work on ${order.id}`} onClick={() => run(writes.pause)}>
          Pause · <span className="font-mono tabular-nums">{spanText(wallNow().getTime() - choice.since.getTime())}</span>
        </Btn>
      ) : (
        <Btn size="sm" busy={busy} aria-label={`Start work on ${order.id}`} disabled={!!choice.why} why={choice.why ?? ''} onClick={() => run(writes.start)}>
          Start
        </Btn>
      )}
      <Fault text={fault} />
    </span>
  )
}
