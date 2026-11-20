import type { StageWork } from './quality'
import type { ChipKind } from '@/data/types'

export function standing(q: number, rated: number, t: Pick<StageWork, 'vsPeers' | 'ratio'>, teamQ: number): [string, ChipKind, string] {
  const gap = teamQ - q
  const clean = gap < 0.1 || gap * rated < 1
  const quick = t.vsPeers >= -5 || t.ratio <= 1
  if (clean && quick) return ['Fast and clean', 'v', 'Keeps to the time budget and the team’s quality. Nothing to do.']
  if (clean) return ['Careful but slow', 'r', 'Quality holds up, but their stages run over budget and behind others doing the same ones.']
  if (quick) return ['Fast, quality below the team', 'r', 'Keeps to the time budget, with quality under the team’s.']
  return ['Behind on both', 'd', 'Quality under the team’s and stages over budget. The one to look at first.']
}
