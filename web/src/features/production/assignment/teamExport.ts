import { createContext } from 'react'
import type { CsvRow } from '@/shared/lib/csv'
import type { TeamViewKey } from '@/domain/orders/desk'
import type { DeskRow } from './team'

export interface TeamExporter {
  run: { current: (() => void) | null }
  ready: (on: boolean) => void
}

export const TeamExport = createContext<TeamExporter>({ run: { current: null }, ready: () => undefined })

export const inTeamView = (r: DeskRow, view: TeamViewKey): boolean => view === 'all' || r[view]

export function teamCsv(rows: readonly DeskRow[], zone: string): CsvRow[] {
  return [
    ['Person', 'Department', 'Work status', 'Current or next order', 'Where', `Due (${zone})`, 'Pending today', 'Completed today', 'Pending from previous days'],
    ...rows.map((r) => [r.name, r.dept, r.state[0], r.on?.line ?? r.idle ?? '', r.on?.sub ?? '', r.checkpoint?.at ?? '', r.today?.todo ?? '', r.today?.done ?? '', r.today?.carried ?? '']),
  ]
}
