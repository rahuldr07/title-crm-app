const STAGE_NAME: Record<string, string> = {
  search: 'Search',
  search_qc: 'Search QC',
  typing: 'Typing',
  typing_qc: 'Typing QC',
  rts: 'RTS',
}

export const stageLabel = (code: string): string => STAGE_NAME[code] ?? code
