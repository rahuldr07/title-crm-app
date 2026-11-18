import { useEffect, useState, type ReactNode } from 'react'
import type { Order } from '@/data/types'
import { useSession } from '@/domain/auth/SessionProvider'
import { workChoice } from '@/domain/orders/orderMoves'
import { useOrderWrites } from '@/domain/orders/useOrdersServer'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { wallNow } from '@/shared/lib/clock'
import { spanText } from '@/shared/lib/format'
import { istClock } from '@/shared/lib/ist'
import { Btn } from './Button'
import { Fault } from './Fault'
import { Zone } from './Zone'

const TICK_MS = 30_000

export interface WorkState {
  working: boolean
  since: Date | null
  busy: boolean
  why: string | null
}

interface WorkLook {
  size?: 'sm' | 'lg'
  display?: 'button' | 'timer'
  children?: (s: WorkState) => ReactNode
}

export function WorkControl({
  state,
  name,
  paused,
  fault = null,
  size = 'sm',
  display = 'button',
  onStart,
  onPause,
  children,
}: WorkLook & { state: WorkState; name: string; paused?: boolean; fault?: string | null; onStart: () => void; onPause: () => void }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!state.since) return undefined
    const timer = setInterval(() => tick((n) => n + 1), TICK_MS)
    return () => clearInterval(timer)
  }, [state.since])
  const span = state.since ? spanText(wallNow().getTime() - state.since.getTime()) : null
  const timer = display === 'timer'
  const button = state.since ? (
    <Btn variant="outline" size={size} busy={state.busy} aria-label={`Pause work on ${name}`} onClick={onPause}>
      {timer ? 'Pause' : <>Pause · <span className="tabular-nums">{span}</span></>}
    </Btn>
  ) : (
    <Btn size={size} variant={timer && children ? 'outline' : 'primary'} busy={state.busy} aria-label={`${timer && paused ? 'Resume' : 'Start'} work on ${name}`} disabled={!!state.why} why={state.why ?? ''} onClick={onStart}>
      {timer ? (paused ? 'Resume work' : 'Start work') : 'Start'}
    </Btn>
  )
  if (!timer && !children)
    return (
      <span className="inline-flex flex-col items-start gap-1">
        {button}
        <Fault text={fault} />
      </span>
    )
  return (
    <div className="tf-work">
      {timer ? (
        <div className="tf-work__timer" role="timer" aria-label="Time on this stage">
          {span ? <span className="tf-work__time">{span}</span> : null}
          <span className="tf-work__since" data-on={state.since ? '' : undefined}>
            {state.since ? (
              <>
                Working since {istClock(state.since)} <Zone z="IST" />
              </>
            ) : paused ? (
              'Paused'
            ) : (
              'Not started'
            )}
          </span>
        </div>
      ) : null}
      <div className="tf-work__actions">
        {children?.(state)}
        <span className="inline-flex flex-col items-start">{button}</span>
      </div>
      <Fault text={fault} />
    </div>
  )
}

export function WorkButton({ order, stage, ...look }: WorkLook & { order: Order; stage: string }) {
  const { account } = useSession()
  const writes = useOrderWrites()
  const [busy, setBusy] = useState(false)
  const [fault, refuse] = useRefusal()
  const choice = workChoice(order, stage, account?.account_id ?? null)

  const run = (write: typeof writes.start) => {
    setBusy(true)
    void write(order, stage).then((done) => {
      setBusy(false)
      refuse(done.failure?.message ?? null)
    })
  }

  return (
    <WorkControl
      {...look}
      state={{ working: !!choice.since, since: choice.since, busy, why: choice.why }}
      name={order.id}
      paused={order.srv?.stages.find((s) => s.stage === stage)?.status === 'in_progress'}
      fault={fault}
      onStart={() => run(writes.start)}
      onPause={() => run(writes.pause)}
    />
  )
}
