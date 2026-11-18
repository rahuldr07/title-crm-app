import type { StageCode, WaitWho } from '@/data/workflow'
import type { Workflow } from '@/domain/company/workflow'
import { waitCells, type WorkflowRules } from '@/domain/company/workflowSave'

export type Draft = WorkflowRules
export type Access = 'works' | 'sees'

export const draftOf = (wf: Workflow): Draft => ({ statuses: wf.statuses, waits: wf.waits, access: wf.access, scale: wf.scale })

const accessKeys = (d: Pick<Draft, 'access'>): Map<string, Access> => new Map(d.access.map((a) => [`${a.stage}|${a.department}`, a.access]))

const waitKeys = (d: Pick<Draft, 'waits'>): Map<string, WaitWho> => new Map(waitCells(d).map((c) => [`${c.stage}|${c.status}`, c.who]))

const differing = <V>(a: Map<string, V>, b: Map<string, V>): number => [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).length

export function changes(draft: Draft, wf: Workflow): number {
  const statuses = draft.statuses.reduce((n, s) => {
    const was = wf.statuses.find((x) => x.code === s.code)
    if (!was) return n + 1
    return n + [s.needsReason !== was.needsReason, s.waitingOn !== was.waitingOn, s.retired !== was.retired].filter(Boolean).length
  }, 0)
  const words = draft.scale.filter((w, i) => w !== wf.scale[i]).length
  return statuses + differing(waitKeys(draft), waitKeys(wf)) + differing(accessKeys(draft), accessKeys(wf)) + words
}

export function setWait(draft: Draft, status: string, stage: StageCode, who: WaitWho | null): Draft {
  const { [status]: _was, ...rest } = draft.waits[stage] ?? {}
  return { ...draft, waits: { ...draft.waits, [stage]: who ? { ...rest, [status]: who } : rest } }
}

export function setAccess(draft: Draft, department: string, stage: StageCode, access: Access | null): Draft {
  const rest = draft.access.filter((a) => !(a.stage === stage && a.department === department))
  return { ...draft, access: access ? [...rest, { stage, department, access }] : rest }
}

export const setStatus = (draft: Draft, code: string, patch: Partial<Pick<Draft['statuses'][number], 'needsReason' | 'waitingOn' | 'retired'>>): Draft => ({
  ...draft,
  statuses: draft.statuses.map((s) => (s.code === code ? { ...s, ...patch } : s)),
})

export const setWord = (draft: Draft, i: number, word: string): Draft => ({ ...draft, scale: draft.scale.map((w, j) => (j === i ? word : w)) })
