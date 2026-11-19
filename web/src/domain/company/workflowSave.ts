import { useQueryClient } from '@tanstack/react-query'
import { STAGE_CODES, type StageCode, type WaitWho } from '@/data/workflow'
import { refusal, type Actor } from '@/domain/auth/permissions'
import { stageLabel } from '@/domain/orders/stageLabel'
import { AppError } from '@/shared/lib/errors'
import { WORKFLOW_EDITOR } from './company'
import { stageName } from './naming'
import { WORKFLOW_KEY } from './useWorkflowServer'
import { changeWorkflow } from './workflow.api'
import { workflowFrom } from './workflow.map'
import { seedRules } from './workflowBook'
import type { Workflow } from './workflow'

export type WorkflowRules = Pick<Workflow, 'statuses' | 'waits' | 'access' | 'scale'>

const stageTitle = (stage: StageCode): string => stageName(stageLabel(stage))

export const waitCells = (rules: Pick<Workflow, 'waits'>): { status: string; stage: StageCode; who: WaitWho }[] =>
  STAGE_CODES.flatMap((stage) =>
    Object.entries(rules.waits[stage] ?? {}).flatMap(([status, who]) => (who ? [{ status, stage, who }] : [])),
  )

export function draftRefusal(rules: WorkflowRules, saved: WorkflowRules): string | null {
  const codes = new Set(rules.statuses.map((s) => s.code))
  const missing = saved.statuses.find((s) => !codes.has(s.code))
  if (missing) return `${missing.name} is missing; retire a status instead of removing it.`
  const known = new Set(saved.statuses.map((s) => s.code))
  const unknown = [...codes, ...waitCells(rules).map((c) => c.status)].find((c) => !known.has(c))
  if (unknown) return `${unknown} is not a waiting status of this company.`
  const unworked = STAGE_CODES.find((stage) => !rules.access.some((a) => a.stage === stage && a.access === 'works'))
  if (unworked) return `${stageTitle(unworked)} needs at least one department that works it.`
  const words = rules.scale.map((w) => w.trim().toLowerCase())
  if (words.length !== 5 || words.some((w) => !w) || new Set(words).size !== 5) return 'The scale needs five different words.'
  return null
}

export function saveWorkflow(actor: Actor, rules: WorkflowRules, saved: WorkflowRules): string | null {
  const refused = refusal(actor, WORKFLOW_EDITOR, 'Changing the workflow') ?? draftRefusal(rules, saved)
  if (refused) return refused
  seedRules.update((r) => ({
    version: r.version + 1,
    statuses: Object.fromEntries(rules.statuses.map((s) => [s.code, { needsReason: s.needsReason, waitingOn: s.waitingOn, retired: s.retired }])),
    waits: rules.waits,
    access: rules.access,
    scale: rules.scale.map((w) => w.trim()),
  }))
  return null
}

export function useWorkflowWrites() {
  const queryClient = useQueryClient()
  return {
    save: async (rules: WorkflowRules, version: number): Promise<{ error: string | null; stale: boolean }> => {
      try {
        const out = await changeWorkflow({
          expected_version: version,
          statuses: rules.statuses.map((s) => ({ code: s.code, needs_reason: s.needsReason, waiting_on: s.waitingOn, retired: s.retired })),
          waits: waitCells(rules),
          access: rules.access.map((a) => ({ stage: a.stage, department_id: a.department, access: a.access })),
          scale: rules.scale.map((w) => w.trim()),
        })
        queryClient.setQueriesData({ queryKey: WORKFLOW_KEY }, workflowFrom(out))
        void queryClient.invalidateQueries({ queryKey: ['book'] })
        return { error: null, stale: false }
      } catch (e) {
        const stale = e instanceof AppError && e.kind === 'conflict'
        if (stale) void queryClient.invalidateQueries({ queryKey: WORKFLOW_KEY })
        return { error: e instanceof AppError ? e.message : 'The server could not be reached. Try again.', stale }
      }
    },
  }
}
