import { useEffect, type MouseEvent, type ReactNode } from 'react'
import type { ChipKind } from '@/data/types'
import { Avatar } from './Avatar'
import { Chip } from './Chip'

export interface RequestStatus { kind: ChipKind; label: string }

let pressed = -Infinity

function once(e: MouseEvent) {
  const hit = (e.target as Element).closest('button, a')
  if (!hit) return
  if (e.timeStamp - pressed < 700) {
    e.preventDefault()
    e.stopPropagation()
  } else if (!hit.hasAttribute('data-step')) pressed = e.timeStamp
}

function hold(e: MouseEvent) {
  if ((e.target as Element).closest('button, a') && e.timeStamp - pressed < 700) e.preventDefault()
}

function Actions({ children }: { children: ReactNode }) {
  useEffect(() => {
    pressed = performance.now()
    return () => {
      pressed = performance.now()
    }
  }, [])
  return (
    <div className="tf-req__actions" onClickCapture={once} onMouseDownCapture={hold}>
      {children}
    </div>
  )
}

export function RequestCard({ kind, status, fact, action }: { kind: string; status: RequestStatus; fact: ReactNode; action?: ReactNode }) {
  return (
    <div className="tf-req tf-req--mine">
      <div className="tf-req__main">
        <div className="tf-req__who">
          <b>{kind}</b>
          <Chip kind={status.kind}>{status.label}</Chip>
        </div>
        <div className="tf-req__sub">{fact}</div>
      </div>
      {action ? <Actions>{action}</Actions> : null}
    </div>
  )
}

export function ApprovalCard({
  who,
  kind,
  status,
  fact,
  facts,
  note,
  actions,
  own,
}: {
  who: string
  kind: string
  status?: RequestStatus
  fact: ReactNode
  facts?: readonly (readonly [string, ReactNode])[]
  note?: { from: string; text: ReactNode }
  actions?: ReactNode
  own?: string
}) {
  return (
    <article className="tf-req" tabIndex={-1} aria-label={`${who}, ${kind}`}>
      <Avatar name={who} />
      <div className="tf-req__main">
        <div className="tf-req__who">
          <b>{who}</b>
          <span className="tf-req__sub">{kind}</span>
          {status ? <Chip kind={status.kind}>{status.label}</Chip> : null}
        </div>
        <div className="tf-req__fact">{fact}</div>
        {facts?.length ? (
          <dl className="tf-req__facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {note ? (
          <div className="tf-req__note">
            <b>{note.from} wrote</b>
            {note.text}
          </div>
        ) : null}
      </div>
      {own ? <p className="tf-req__actions tf-req__sub">{own}</p> : actions ? <Actions>{actions}</Actions> : null}
    </article>
  )
}

export function DecidedRow({ outcome, children }: { outcome: 'approved' | 'declined'; children: ReactNode }) {
  return (
    <div className="tf-req tf-req--done">
      {outcome === 'approved' ? <Chip kind="v">Approved</Chip> : <Chip>Declined</Chip>}
      <span>{children}</span>
    </div>
  )
}
