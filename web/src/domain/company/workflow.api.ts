import { z } from 'zod/mini'
import { http } from '@/shared/lib/http/client'

const Stage = z.enum(['search', 'search_qc', 'typing', 'typing_qc', 'rts'])

export const WorkflowOut = z.object({
  version: z.number(),
  statuses: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      needs_reason: z.boolean(),
      pauses_clock: z.boolean(),
      waiting_on: z.nullable(z.enum(['client', 'county', 'lead'])),
      retired: z.boolean(),
    }),
  ),
  waits: z.array(z.object({ status: z.string(), stage: Stage, who: z.enum(['holder', 'department']) })),
  access: z.array(z.object({ stage: Stage, department_id: z.string(), access: z.enum(['works', 'sees']) })),
  scale: z.array(z.string()),
})

export type WireWorkflow = z.infer<typeof WorkflowOut>

export const fetchWorkflow = () => http.get('/workflow', { schema: WorkflowOut })

interface WorkflowChange {
  expected_version: number
  statuses: { code: string; needs_reason: boolean; waiting_on: 'client' | 'county' | 'lead' | null; retired: boolean }[]
  waits: WireWorkflow['waits']
  access: WireWorkflow['access']
  scale: string[]
}

export const changeWorkflow = (body: WorkflowChange) => http.post('/workflow/change', body, { schema: WorkflowOut })
