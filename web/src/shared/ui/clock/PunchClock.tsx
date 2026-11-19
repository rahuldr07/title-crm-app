import type { ReactNode } from 'react'
import type { ChipKind } from '@/data/types'
import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'

export function PunchClock({
  status,
  shift,
  figure,
  unit,
  actions,
  facts,
  zone,
  children,
}: {
  status: { kind: ChipKind; label: string }
  shift: string
  figure: string
  unit?: string
  actions: ReactNode
  facts: readonly (readonly [string, ReactNode])[]
  zone: string
  children?: ReactNode
}) {
  return (
    <Card padded className="tf-punch">
      <div>
        <div className="tf-punch__top">
          <Chip kind={status.kind}>{status.label}</Chip>
          <span>{shift}</span>
        </div>
        <p className="tf-punch__fig">
          {figure}
          {unit ? <small>{unit}</small> : null}
        </p>
      </div>
      <div className="tf-punch__acts">{actions}</div>
      <ul className="tf-punch__facts">
        {facts.map(([k, v], i) => (
          <li key={i}>
            {k} <b>{v}</b>
          </li>
        ))}
        <li>All times {zone}</li>
      </ul>
      {children ? <div className="tf-punch__more">{children}</div> : null}
    </Card>
  )
}
