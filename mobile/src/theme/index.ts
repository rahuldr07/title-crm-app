import { useColorScheme } from 'react-native'
import { dark, light, shadow, shadowDark, type Palette, type StageTone } from './tokens'

export * from './tokens'

export type Theme = { c: Palette; shadow: typeof shadow | typeof shadowDark; dark: boolean }

export function useTheme(): Theme {
  const scheme = useColorScheme()
  return scheme === 'dark' ? { c: dark, shadow: shadowDark, dark: true } : { c: light, shadow, dark: false }
}

const STAGE_TONE: Record<string, StageTone> = {
  search: 'search',
  search_qc: 'searchQc',
  typing: 'typing',
  typing_qc: 'typingQc',
  rts: 'rts',
  sent: 'sent',
  cancelled: 'cancelled',
  canceled: 'cancelled',
}

export const toneOfStatus = (status: string): StageTone => STAGE_TONE[status] ?? 'hold'

const STAGE_LABEL: Record<string, string> = {
  search: 'Search',
  search_qc: 'Search QC',
  typing: 'Typing',
  typing_qc: 'Typing QC',
  rts: 'Ready to send',
  sent: 'Sent',
  new: 'New',
  cancelled: 'Cancelled',
  canceled: 'Cancelled',
}

const STAGE_SHORT: Record<string, string> = {
  search: 'S',
  search_qc: 'SQC',
  typing: 'T',
  typing_qc: 'TQC',
  rts: 'RTS',
  sent: 'Sent',
}

export const statusLabel = (status: string): string =>
  STAGE_LABEL[status] ?? status.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase())

export const statusShort = (status: string): string => STAGE_SHORT[status] ?? 'Hold'

export const STAGES = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const
