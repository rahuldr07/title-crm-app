import { LinkButton } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { cn } from '@/shared/lib/cn'
import { Kanban } from '@/shared/ui/Kanban'
import { useSession } from '@/domain/auth/SessionProvider'
import { stageTotals } from '@/domain/leads/leads.map'
import { usd } from '@/domain/clients/clients.map'
import type { MoveResult } from '@/shared/lib/kanban'

export interface LeadRow {
  id: string
  company: string
  stage: string
  contact: string
  owner: string
  next: string | null
  idle: string
  tone: 'warn' | 'bad' | undefined
  flag: string | null
  deal: string | null
  value: string | null
  search: string
  onOpen: () => void
}

const TONE = { warn: 'text-warning-text', bad: 'text-danger-text' } as const

export interface LeadMoves {
  onMove: (r: LeadRow, to: string) => MoveResult | Promise<MoveResult>
  canMove?: (r: LeadRow, to: string) => string | null
}

export function ProspectBoard({ rows, stages, priced, moves }: { rows: LeadRow[]; stages: readonly (readonly [string, string])[]; priced: boolean; moves: LeadMoves }) {
  const { can } = useSession()
  const priceOn = priced && can('pricing')
  const totals = priceOn ? stageTotals(rows) : {}
  const label = (key: string) => stages.find(([k]) => k === key)?.[1] ?? key
  return (
    <Kanban
      fill={rows.length > 12}
      label="Prospects by stage, scrolls sideways"
      columns={stages.map(([key, name]) => ({
        key,
        label: name,
        empty: `No prospect is ${name.toLowerCase()}. Drag one here to move it.`,
        ...(totals[key] ? { total: usd(totals[key]) } : {}),
      }))}
      items={rows}
      idOf={(r) => r.id}
      columnOf={(r) => r.stage}
      nameOf={(r) => r.company}
      {...(moves.canMove ? { canMove: moves.canMove } : {})}
      onMove={moves.onMove}
      moved={(r, to) => ({ title: `${r.company} moved to ${label(to)}`, rec: r.company, ...(to === 'won' ? { text: 'Open the prospect to make it a client.', link: { label: 'Open the prospect', on: r.onOpen } } : {}) })}
      renderCard={(r) => (
        <>
          <LinkButton className="justify-start text-left font-semibold pointer-coarse:min-h-11" label={`Open ${r.company}`} onClick={r.onOpen}>
            {r.company}
          </LinkButton>
          <span>{r.contact === '—' ? r.owner : `${r.contact} · ${r.owner}`}</span>
          <span className={cn(r.tone && TONE[r.tone])}>Last contact {r.idle}</span>
          {r.next && !r.flag ? <span>{r.next}</span> : null}
          {priceOn && r.deal ? <span className="font-mono tabular-nums">{r.deal}</span> : null}
          {r.flag ? (
            <span>
              <Chip kind="r">{r.flag}</Chip>
            </span>
          ) : null}
        </>
      )}
    />
  )
}
