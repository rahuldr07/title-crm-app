import type { ChipKind } from '@/data/types'
import { deskWords, overCheckpoint, type TeamViewKey } from '@/domain/orders/desk'
import type { DeskPerson } from '@/domain/orders/desk.api'
import { spanText } from '@/shared/lib/format'

export const TEAM_VIEWS: [TeamViewKey, string][] = [
  ['look', 'Needs a look'],
  ['all', 'Everyone'],
  ['working', 'Working'],
  ['idle', 'Idle'],
]

export const viewOf = (keyOrLabel: string | undefined): TeamViewKey => TEAM_VIEWS.find(([k, l]) => k === keyOrLabel || l === keyOrLabel)?.[0] ?? 'look'

export const labelOf = (view: TeamViewKey): string => TEAM_VIEWS.find(([k]) => k === view)?.[1] ?? ''

const since = (at: string | null | undefined, now: Date): string => (at ? ` ${spanText(now.getTime() - new Date(at).getTime())}` : '')

export function teamState(p: DeskPerson, now: Date): [string, ChipKind] {
  if (overCheckpoint(p, now)) return ['Past checkpoint', 'd']
  if (p.state === 'working') return [`Working${since(p.working?.since, now)}`, 'v']
  if (p.state === 'idle') return [`Idle${since(p.last_action_at, now)}`, 'r']
  if (p.state === 'off') return ['Not checked in', 'n']
  return [deskWords(p.state), 'n']
}

export const teamTitle = (departments: readonly { name: string }[]): string =>
  departments.length === 1 && departments[0] ? `Team · ${departments[0].name}` : 'Team'
