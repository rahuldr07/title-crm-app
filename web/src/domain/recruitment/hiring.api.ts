import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Stage = z.enum(['applied', 'screened', 'interview', 'offer', 'verification', 'joined', 'rejected'])
const Employment = z.enum(['full_time', 'part_time', 'contract', 'intern'])

const Opening = z.object({
  id: z.string(),
  title: z.string(),
  department_id: z.nullable(z.string()),
  seats: z.number(),
  filled: z.number(),
  employment_type: Employment,
  reason: z.string(),
  status: z.enum(['open', 'closed']),
  opened_at: z.string(),
  closed_at: z.nullable(z.string()),
})

const Candidate = z.object({
  id: z.string(),
  opening_id: z.string(),
  opening_title: z.string(),
  full_name: z.string(),
  experience_years: z.string(),
  source: z.string(),
  note: z.string(),
  stage: Stage,
  rejected_reason: z.nullable(z.string()),
  staff_member_id: z.nullable(z.string()),
  applied_at: z.string(),
  joined_at: z.nullable(z.string()),
})

const Joined = z.object({ candidate: Candidate, staff: z.object({ id: z.string(), full_name: z.string() }) })

export type WireOpening = z.infer<typeof Opening>
export type WireCandidate = z.infer<typeof Candidate>
export type StageCode = z.infer<typeof Stage>
export type EmploymentCode = z.infer<typeof Employment>

export interface OpeningBody {
  title: string
  department_id?: string
  seats: number
  employment_type: EmploymentCode
  reason: string
}

export interface JoinBody {
  joined_on: string
  work_email?: string
  employee_code?: string
  phone_e164?: string
  born_on?: string
  department_ids?: string[]
}

export const fetchOpenings = () => http.get('/recruitment/openings', { schema: z.array(Opening) })
export const fetchCandidates = () => http.get('/recruitment/candidates', { schema: z.array(Candidate) })
export const addOpening = (body: OpeningBody) => http.post('/recruitment/openings/add', body, { schema: Opening })
export const closeOpening = (id: string) => http.post(`/recruitment/openings/${id}/close`)
export const addCandidate = (body: { opening_id: string; full_name: string; experience_years: string; source: string; note: string }) =>
  http.post('/recruitment/candidates/add', body, { schema: Candidate })
export const advanceCandidate = (id: string) => http.post(`/recruitment/candidates/${id}/advance`, undefined, { schema: Candidate })
export const rejectCandidate = (id: string, reason: string) => http.post(`/recruitment/candidates/${id}/reject`, { reason }, { schema: Candidate })
export const reopenCandidate = (id: string) => http.post(`/recruitment/candidates/${id}/reopen`, undefined, { schema: Candidate })
export const joinCandidate = (id: string, body: JoinBody) => http.post(`/recruitment/candidates/${id}/join`, body, { schema: Joined })
