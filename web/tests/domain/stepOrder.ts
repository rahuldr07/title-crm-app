import type { Order, ServerStage, ServerViewer } from '@/data/types'
import type { NextStep, Viewer } from '@/domain/orders/nextStep'

export const SATHYA = 'acc-sathya'
export const JP = 'acc-jp'
export const PAVAN = 'acc-pavan'
export const DAMODARAN = 'acc-damodaran'
export const GOWTHAMI = 'acc-gowthami'
export const LEAD = 'acc-lead'
export const OTHER = 'acc-other'

export const NAMES = new Map([
  [SATHYA, 'Sathya Moorthy'],
  [JP, 'JP Ramesh'],
  [PAVAN, 'Pavan Kumar'],
  [DAMODARAN, 'Damodaran M'],
  [GOWTHAMI, 'Gowthami K'],
])

export const NOW = new Date(Date.UTC(2026, 10, 17, 9, 30))
const WORKING_SINCE = new Date(Date.UTC(2026, 10, 17, 8, 22))

const ORDER = ['search', 'search_qc', 'typing', 'typing_qc', 'rts'] as const
const TITLE: Record<string, string> = { search: 'Search', search_qc: 'Search QC', typing: 'Typing', typing_qc: 'Typing QC', rts: 'RTS' }
const CODE: Record<string, string> = { sq: 'search_qc', tqc: 'typing_qc', docreq: 'doc_req', fee: 'fee_approval' }

interface Spec {
  holder?: string | null
  working?: boolean
  worked?: Partial<Record<string, string>>
  resume?: string
  sentAt?: Date
  cancelReason?: string
  due?: Date
  viewer?: ServerViewer
}

export function orderAt(at: string, spec: Spec = {}): Order {
  const code = CODE[at] ?? at
  const waiting = ['doc_req', 'fee_approval', 'hold', 'eff_date', 'clarification'].includes(code)
  const where = waiting ? (spec.resume ?? 'search') : code === 'upload' ? 'rts' : code === 'sent' || code === 'canceled' ? 'rts' : code
  const here = ORDER.indexOf(where as (typeof ORDER)[number])
  const stages: ServerStage[] = ORDER.map((stage, i) => {
    const isHere = i === here
    const done = i < here || code === 'sent'
    return {
      stage,
      name: TITLE[stage] ?? stage,
      status: done ? 'finished' : isHere ? (spec.working ? 'in_progress' : 'assigned') : 'unplaced',
      checkpoint: new Date(2026, 10, 17, 18, 0),
      finished: done ? new Date(2026, 10, 17, 9, 0) : null,
      finishedBy: done ? (spec.worked?.[stage] ?? 'someone-else') : null,
      assignee: isHere ? (spec.holder === undefined ? SATHYA : spec.holder) : (spec.worked?.[stage] ?? null),
      assigneeName: null,
      workingSince: isHere && spec.working ? WORKING_SINCE : null,
    }
  })
  return {
    id: 'ORD-00042',
    cl: 'Meridian Group',
    pr: 'FS',
    stt: 'search',
    st: 'PA',
    co: 'Cambria',
    prop: '12 Main St',
    a: {},
    due: spec.due ?? new Date(2026, 10, 18, 12, 0),
    recv: new Date(2026, 10, 16, 9, 0),
    fee: 0,
    age: '',
    ...(spec.sentAt ? { sentAt: spec.sentAt } : {}),
    srv: {
      uuid: 'u1',
      version: 1,
      code,
      resume: waiting ? where : null,
      standing: 'open',
      slaStanding: 'on_track',
      tier: 'standard',
      promiseHours: 24,
      turnaroundHours: 24,
      clientId: 'c1',
      productId: 'p1',
      feeText: null,
      dueIso: '',
      pausedIso: null,
      stages,
      cancelReason: spec.cancelReason ?? null,
      cancelNote: null,
      reopenReason: null,
      reopenNote: null,
      waiting: null,
      holder: null,
      sentBack: false,
      charges: 0,
      viewer: spec.viewer ?? null,
    },
  }
}

export const viewer = (id: string, caps: string[] = []): Viewer => ({ id, caps: new Set(caps) })
export const keys = (s: NextStep): string[] => s.actions.map((a) => a.key)
export const primary = (s: NextStep) => s.actions.find((a) => a.primary)
