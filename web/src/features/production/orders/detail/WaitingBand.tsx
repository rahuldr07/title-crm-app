import type { ReactNode } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { KeyValues } from '@/shared/ui/DetailList'

export interface WaitFacts {
  reason: string | null
  setBy: ReactNode
  backTo: string
}

export function WaitingBand({ title, line, facts, children }: { title: string; line: string; facts: WaitFacts; children?: ReactNode }) {
  const rows: [ReactNode, ReactNode][] = [
    ...(facts.reason ? ([['Reason', facts.reason]] as [ReactNode, ReactNode][]) : []),
    ...(facts.setBy ? ([['Set by', facts.setBy]] as [ReactNode, ReactNode][]) : []),
    ['Comes back to', facts.backTo],
  ]
  return (
    <Banner tone="warning" role="status" className="mb-0" title={title} below={<KeyValues rows={rows} />} action={children}>
      {line}
    </Banner>
  )
}
