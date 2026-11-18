import { useMemo } from 'react'
import { WAITING_ON, type StageAccess, type StageCode, type WaitGrid, type WaitingOn } from '@/data/workflow'
import type { OrderStatus } from '@/data/types'
import { pausesClock } from '@/domain/assignment/sla'
import { statusKey } from '@/domain/clients/clients.map'
import { useStore, useStoreSlice } from '@/shared/lib/store'
import { companyStore, seededStatusName } from './companyStore'
import { currentStatuses, statusName, useStatuses, type StatusRow } from './statuses'
import { ruleOf, seedRules, type SeedRules } from './workflowBook'

export type WaitingStatus = { code: string; name: string; needsReason: boolean; pausesClock: boolean; waitingOn: WaitingOn | null; retired: boolean }
export type Workflow = { version: number; statuses: readonly WaitingStatus[]; waits: WaitGrid; access: readonly StageAccess[]; scale: readonly string[]; server: boolean }

const seedWorkflow = (statuses: readonly StatusRow[], rules: SeedRules): Workflow => ({
  version: rules.version,
  statuses: Object.keys(WAITING_ON).map((code) => {
    const key = statusKey(code)
    const kept = statuses.some(([k]) => k === key)
    const rule = ruleOf(rules, code)
    return {
      code,
      name: kept ? statusName(key, statuses) : (seededStatusName(key) ?? code),
      needsReason: rule.needsReason,
      pausesClock: pausesClock(key as OrderStatus),
      waitingOn: rule.waitingOn,
      retired: !kept || rule.retired,
    }
  }),
  waits: rules.waits,
  access: rules.access,
  scale: rules.scale,
  server: false,
})

export const currentWorkflow = (): Workflow => companyStore.get().workflow ?? seedWorkflow(currentStatuses(), seedRules.get())

export function useWorkflow(): Workflow {
  const held = useStoreSlice(companyStore, (c) => c.workflow)
  const clock = useStoreSlice(companyStore, (c) => c.clock)
  const statuses = useStatuses()
  const rules = useStore(seedRules)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `pausesClock()` reads the clock from the store, so a clock edit must rebuild the seed
  return useMemo(() => held ?? seedWorkflow(statuses, rules), [held, statuses, rules, clock])
}

export function waitsAt(wf: Pick<Workflow, 'statuses' | 'waits'>, stage: StageCode, who: { holds: boolean; works: boolean; lead: boolean }): string[] {
  const cells = wf.waits[stage] ?? {}
  return wf.statuses
    .filter((s) => !s.retired && (who.lead || (who.holds && cells[s.code] === 'holder') || (who.works && cells[s.code] === 'department')))
    .map((s) => s.code)
}

export const worksOf = (wf: Workflow, departments: readonly string[]): ReadonlySet<StageCode> =>
  new Set(wf.access.filter((a) => a.access === 'works' && departments.includes(a.department)).map((a) => a.stage))
