import type { Where } from '@/domain/company/workflowLine'

export type LineGroup = 'main' | 'branch' | 'off'

export const LINE_GROUPS: readonly (readonly [LineGroup, string])[] = [
  ['main', 'Main line'],
  ['branch', 'Exception branches'],
  ['off', 'Off the line'],
]

export const lineGroup = (w: Where | undefined): LineGroup =>
  !w ? 'off' : w.kind === 'step' || w.kind === 'part' || w.kind === 'end' ? 'main' : w.kind === 'branch' ? 'branch' : 'off'

export const lineDetail = (w: Where | undefined): string =>
  !w
    ? ''
    : w.kind === 'step'
      ? `Step ${w.n} of ${w.of}`
      : w.kind === 'part'
        ? `Part of step ${w.n}, ${w.stage}`
        : w.kind === 'end'
          ? 'The end: delivered'
          : ''
