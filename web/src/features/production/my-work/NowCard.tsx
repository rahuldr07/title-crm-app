import { useEffect, useRef, useState } from 'react'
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
import { addressOf, dueWords, isReturned, metaOf, passFocus, takeFocus } from './myWork'
import { ReturnedNote } from './ReturnedNote'
import { useVariant } from '@/shared/lib/appearance'

const RUNS: ReadonlySet<string> = new Set(['start', 'finish', 'mark-sent'])
const HOLDS: ReadonlySet<string> = new Set(['work', 'rate', 'deliver'])

export function NowCard({ order, started, waits = false }: { order: Order; started: boolean; waits?: boolean }) {
  const navigate = useGo()
  const reference = useVariant() === 'reference'
  const { o, step } = useOrderStep(order)
  const { run, busy } = useStepRun(o, step.stage)
  const [fault, setFault] = useState<string | null>(null)
  const due = dueWords(o)
  const holds = HOLDS.has(step.kind)
  const main = holds ? step.actions.find((a) => a.primary && RUNS.has(a.key)) : undefined
  const rates = holds && step.actions.some((a) => a.key === 'rate-pass')
  const timed = holds && !!o.srv && step.actions.some((a) => a.key === 'pause')
  const where = holds ? '' : step.kind === 'view' ? step.line.replace(/^View only\. /, '') : step.title
  const head = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (takeFocus()) head.current?.focus()
  }, [])
  const open = () => navigate({ to: '/orders/$orderId', params: { orderId: o.id } })
  const go = async (e: { currentTarget: Element }) => {
    if (!main || busy) return
    passFocus(main.key !== 'start' && e.currentTarget.contains(document.activeElement))
    const refused = await run(main.key)
    setFault(refused)
    if (refused) passFocus(false)
    else setTimeout(() => passFocus(false), 1000)
  }
  const buttons = (
    <>
      {main ? (
        <Btn busy={busy} {...blockedBy(main.why)} onClick={(e) => void go(e)}>
          {main.label}
        </Btn>
      ) : null}
      {rates ? (
        <Btn variant={main ? 'outline' : 'primary'} onClick={open}>
          Open and rate
        </Btn>
      ) : null}
      {rates ? null : (
        <Btn variant="outline" onClick={open}>
          Open the order
        </Btn>
      )}
    </>
  )

  return (
    <WorkingCard
      label={waits ? 'Waiting on you' : !started ? (reference ? 'Priority order' : 'Up next') : checkedBy(step.stage) ? 'Checking now' : 'Working now'}
      stage={<Status code={o.stt} />}
      due={{
        label: reference ? 'Client due (ET)' : 'Due to the client',
        value: due.late ? <span className="text-danger-text">{due.left}</span> : due.left,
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
      <h2 ref={head} tabIndex={-1} className="m-0 text-lg font-semibold">
        {addressOf(o)}
      </h2>
      <p className="m-0 mt-1 text-13 text-ink2">{metaOf(o, true)}</p>
      {where ? <p className="m-0 mt-3 text-sm">{where}</p> : null}
      {isReturned(o) ? (
        <div className="mt-3">
          <ReturnedNote order={o} />
        </div>
      ) : null}
    </WorkingCard>
  )
}
