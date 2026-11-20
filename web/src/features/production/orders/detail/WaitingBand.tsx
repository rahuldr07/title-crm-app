import type { ReactNode } from 'react'
import { Banner } from '@/shared/ui/Banner'

export interface WaitFacts {
  reason: string | null
  setBy: ReactNode
  backTo: string
}

export function WaitingBand({ title, line, facts, children }: { title: string; line: string; facts: WaitFacts; children?: ReactNode }) {
  const told = facts.reason || facts.setBy ? (
    <p className="m-0 text-13">
      {facts.reason ? <>“{facts.reason}”</> : null}
      {facts.reason && facts.setBy ? ' · ' : null}
      {facts.setBy ? <>set by {facts.setBy}</> : null}
    </p>
  ) : undefined
  return (
    <Banner tone="warning" role="status" className="mb-0" title={title} below={told} action={children}>
      {line}
    </Banner>
  )
}
