import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Stage = z.enum(['search', 'search_qc', 'typing', 'typing_qc', 'rts'])

const ExceptionStage = z.object({
  order_id: z.string(),
  number: z.string(),
  client_id: z.string(),
  stage: Stage,
  detail: z.string(),
  rule: z.string(),
  received_at: z.string(),
  due_at: z.string(),
  checkpoint_at: z.nullable(z.string()),
})

const ExceptionGroup = z.object({
  cause: z.string(),
  title: z.string(),
  advice: z.string(),
  count: z.number(),
  stages: z.array(ExceptionStage),
})

const Exceptions = z.object({ day: z.string(), total: z.number(), ready: z.number(), groups: z.array(ExceptionGroup) })

const CapacityRow = z.object({
  staff_member_id: z.string(),
  account_id: z.string(),
  name: z.string(),
  departments: z.array(z.string()),
  target: z.number(),
  load: z.number(),
  room: z.number(),
  available: z.boolean(),
})

const Capacity = z.object({ day: z.string(), people: z.array(CapacityRow) })

const Replace = z.object({ placed: z.number(), replaced: z.number(), cleared: z.number(), kept: z.number(), carried: z.number() })

export type WireStageCode = z.infer<typeof Stage>
export type WireExceptionStage = z.infer<typeof ExceptionStage>
export type WireExceptionGroup = z.infer<typeof ExceptionGroup>
export type WireExceptions = z.infer<typeof Exceptions>
export type WireCapacityRow = z.infer<typeof CapacityRow>
export type WireCapacity = z.infer<typeof Capacity>

export interface PlaceBody {
  staff_member_id: string
  expected_assignee_id?: string
  planned_on?: string
  confirm?: string[]
  override_reason?: string
}

export const fetchExceptions = () => http.get('/assignment/exceptions', { schema: Exceptions })
export const fetchCapacity = () => http.get('/assignment/capacity', { schema: Capacity })
const WorkItem = z.object({
  order_id: z.string(),
  number: z.string(),
  stage: Stage,
  status: z.string(),
  checkpoint_at: z.nullable(z.string()),
  due_at: z.string(),
  order_status: z.string(),
})

export type WireWorkItem = z.infer<typeof WorkItem>

export const fetchMyWork = (staffMemberId?: string) =>
  http.get(`/assignment/my-work${staffMemberId ? `?staff_member_id=${encodeURIComponent(staffMemberId)}` : ''}`, { schema: z.object({ target: z.nullable(z.number()), load: z.number(), items: z.array(WorkItem) }) })
export const replaceNow = () => http.post('/assignment/replace', undefined, { schema: Replace })

const stagePath = (orderId: string, stage: WireStageCode, verb: 'assign' | 'reassign' | 'unassign') =>
  `/orders/${orderId}/stages/${stage}/${verb}`

export const assignStage = (orderId: string, stage: WireStageCode, body: PlaceBody) => http.post(stagePath(orderId, stage, 'assign'), body)
export const reassignStage = (orderId: string, stage: WireStageCode, body: PlaceBody) => http.post(stagePath(orderId, stage, 'reassign'), body)
export const unassignStage = (orderId: string, stage: WireStageCode) => http.post(stagePath(orderId, stage, 'unassign'))

const AllPick = z.object({ stage: Stage, staff_member_id: z.string(), name: z.string(), load: z.number(), target: z.number(), over_target: z.boolean() })
const AllLeft = z.object({ stage: Stage, cause: z.string(), detail: z.string() })
const AllPreview = z.object({ day: z.string(), picks: z.array(AllPick), left: z.array(AllLeft), over_target: z.boolean() })

export type WireAllPreview = z.infer<typeof AllPreview>

export const previewAssignAll = (orderId: string) => http.post(`/orders/${orderId}/stages/assign-all/preview`, undefined, { schema: AllPreview })
export const assignAll = (orderId: string, body: { confirm?: string[]; override_reason?: string }) =>
  http.post(`/orders/${orderId}/stages/assign-all`, body, { schema: AllPreview })

export const STAGE_LABEL: Record<WireStageCode, string> = {
  search: 'Search',
  search_qc: 'Search QC',
  typing: 'Typing',
  typing_qc: 'Typing QC',
  rts: 'Ready to send',
}
