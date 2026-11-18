export interface NamingRow {
  concept: string
  name: string
  short: string
  used: string
  stage: string | null
  status: string | null
}

export const NAMING: NamingRow[] = [
  { concept: 'Title search', name: 'Search', short: 'S', used: 'board, reports, exports', stage: 'Search', status: 'search' },
  { concept: 'Second search check', name: 'Search QC', short: 'S.Q', used: 'board, reports, exports', stage: 'Search QC', status: 'sq' },
  { concept: 'Data entry', name: 'Typing', short: 'T', used: 'board, reports, exports', stage: 'Typing', status: 'typing' },
  { concept: 'Typing check', name: 'Typing QC', short: 'T.Q', used: 'board, reports, exports', stage: 'Typing QC', status: 'tqc' },
  { concept: 'Ready to send', name: 'RTS', short: 'RTS', used: 'board', stage: 'RTS', status: 'rts' },
  { concept: 'Document request', name: 'Doc Req', short: 'DR', used: 'board, exception branch', stage: 'Doc Req', status: 'docreq' },
  { concept: 'Delivered', name: 'Sent', short: '—', used: 'reports, invoicing', stage: null, status: 'sent' },
]

export interface ClockCfg {
  start: string
  run: string
  tz: string
  pause: Record<string, boolean>
}

export const CLOCK: ClockCfg = {
  start: 'email',
  run: '247',
  tz: 'ET',
  pause: {
    'Doc Req': true,
    'Fee Approval': true,
    Clarification: true,
    'Eff Date': true,
    Hold: true,
    Search: false,
    Typing: false,
  },
}

export type StageCode = 'search' | 'search_qc' | 'typing' | 'typing_qc' | 'rts'
export type WaitWho = 'holder' | 'department'
export type WaitGrid = Readonly<Partial<Record<string, Readonly<Partial<Record<string, WaitWho>>>>>>
export type WaitingOn = 'client' | 'county' | 'lead'
export type StageAccess = { stage: StageCode; department: string; access: 'works' | 'sees' }

export const WAITING_ON: Readonly<Record<string, WaitingOn>> = {
  doc_req: 'client',
  hold: 'lead',
  fee_approval: 'client',
  eff_date: 'county',
  clarification: 'client',
}

const FIVE_BY_HOLDER: Readonly<Record<string, WaitWho>> = Object.fromEntries(Object.keys(WAITING_ON).map((c) => [c, 'holder' as const]))

export const WAITS: WaitGrid = { search: FIVE_BY_HOLDER, search_qc: FIVE_BY_HOLDER }

export const SCALE: readonly string[] = ['Critical', 'Non critical', 'MIS', 'Average', 'Good']

export const STAGE_ACCESS: readonly StageAccess[] = [
  { stage: 'search', department: 'search', access: 'works' },
  { stage: 'search_qc', department: 'sqc', access: 'works' },
  { stage: 'typing', department: 'typing', access: 'works' },
  { stage: 'typing_qc', department: 'tqc', access: 'works' },
  { stage: 'rts', department: 'rts', access: 'works' },
  { stage: 'search', department: 'sqc', access: 'sees' },
  { stage: 'typing', department: 'tqc', access: 'sees' },
]

export const STAGE_CODES: readonly StageCode[] = ['search', 'search_qc', 'typing', 'typing_qc', 'rts']
