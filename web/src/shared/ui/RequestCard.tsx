import type { ReactNode } from 'react'
import type { ChipKind } from '@/data/types'
import { Avatar } from './Avatar'
import { Chip } from './Chip'
import { Held, holdScope } from './Held'
import { useVariant } from '@/shared/lib/appearance'

export interface RequestStatus { kind: ChipKind; label: string }

const cards = holdScope()

function Actions({ children }: { children: ReactNode }) {
  return (
    <Held scope={cards} fresh className="tf-req__actions">
      {children}
    </Held>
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
  line,
}: {
  who: string
  kind: string
  status?: RequestStatus
  fact: ReactNode
  facts?: readonly (readonly [string, ReactNode])[]
  note?: { from: string; text: ReactNode }
  actions?: ReactNode
  own?: string
  line?: boolean
}) {
  const reference = useVariant() === 'reference'
  if (line && reference) {
    return (
      <article className="tf-req tf-req--line" tabIndex={-1} aria-label={`${who}, ${kind}`}>
        <Avatar name={who} />
        <div className="tf-req__main">
          <div className="tf-req__who">
            <b>{who}</b>
            <Chip kind="b">{kind}</Chip>
            {status ? <Chip kind={status.kind}>{status.label}</Chip> : null}
          </div>
          <p className="tf-req__line">
            {fact}
            {note ? <> · {note.text}</> : null}
          </p>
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
        </div>
        {own ? <p className="tf-req__actions tf-req__sub">{own}</p> : actions ? <Actions>{actions}</Actions> : null}
      </article>
    )
  }
  return (
    <article className="tf-req" tabIndex={-1} aria-label={`${who}, ${kind}`}>
      <Avatar name={who} />
      <div className="tf-req__main">
        <div className="tf-req__who">
          <b>{who}</b>
          <span className="tf-req__sub">{kind}</span>
          {status ? <Chip kind={status.kind}>{status.label}</Chip> : null}
          <span className="tf-req__fact">{fact}</span>
        </div>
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
          <p className="tf-req__note" tabIndex={0}>
            “{note.text}” — {note.from}
          </p>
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
