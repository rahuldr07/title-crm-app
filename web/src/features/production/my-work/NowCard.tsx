import { useState } from 'react'
import type { Order } from '@/data/types'
import { checkedBy } from '@/domain/orders/stepView'
import { useGo } from '@/shared/hooks/useGo'
import { useOrderStep } from '@/shared/hooks/useOrderStep'
import { useStepRun } from '@/shared/hooks/useStepRun'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Btn } from '@/shared/ui/Button'
import { Status } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { WorkButton } from '@/shared/ui/WorkButton'
import { WorkingCard } from '@/shared/ui/WorkingCard'
import { Zone } from '@/shared/ui/Zone'
import { addressOf, dueWords, metaOf } from './myWork'

const RUNS: ReadonlySet<string> = new Set(['start', 'finish', 'move-on', 'mark-sent'])

export function NowCard({ order, started }: { order: Order; started: boolean }) {
  const navigate = useGo()
  const { o, step } = useOrderStep(order)
  const { run, busy } = useStepRun(o, step.stage)
  const [fault, setFault] = useState<string | null>(null)
  const due = dueWords(o)
  const main = step.actions.find((a) => a.primary && RUNS.has(a.key))
  const rates = step.actions.some((a) => a.key === 'rate-pass')
  const timed = !!o.srv && step.actions.some((a) => a.key === 'pause')
  const open = () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })
  const go = async () => {
    if (!main || busy) return
    setFault(await run(main.key))
  }
  const buttons = (
    <>
      {main ? (
        <Btn busy={busy} {...blockedBy(main.why)} onClick={() => void go()}>
          {main.label}
        </Btn>
      ) : null}
      {rates ? (
        <Btn variant={main ? 'outline' : 'primary'} onClick={open}>
          Open and rate
        </Btn>
      ) : null}
      <Btn variant="outline" onClick={open}>
        Open the order
      </Btn>
    </>
  )

  return (
    <WorkingCard
      label={!started ? 'Up next' : checkedBy(step.stage) ? 'Checking now' : 'Working now'}
      stage={<Status code={o.stt} />}
      due={{
        label: 'Due to the client',
        value: due.left,
        lines: [
          <>
            {due.et} <Zone z="ET" />
          </>,
          <>
            {due.ist} <Zone z="IST" />
          </>,
        ],
      }}
      actions={
        <>
          {timed && step.stage ? (
            <WorkButton order={o} stage={step.stage} display="timer">
              {() => buttons}
            </WorkButton>
          ) : (
            buttons
          )}
          {fault ? (
            <div className="basis-full">
              <Fault text={fault} />
            </div>
          ) : null}
        </>
      }
    >
      <h2 className="m-0 text-lg font-semibold">{addressOf(o)}</h2>
      <p className="m-0 mt-1 text-13 text-ink2">{metaOf(o, true)}</p>
    </WorkingCard>
  )
}
