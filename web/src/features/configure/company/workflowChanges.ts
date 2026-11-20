import { STAGE_CODES, type StageCode } from '@/data/workflow'
import type { Workflow } from '@/domain/company/workflow'
import type { Draft } from '@/domain/company/workflowDraft'

export type Change = { stage: StageCode | null; text: string }

const WAITS_ON: Record<string, string> = { client: 'the client', county: 'the county', lead: 'a lead', none: 'nobody named' }

export function workflowChanges(draft: Draft, wf: Workflow, stageTitle: (s: StageCode) => string, deptName: (id: string) => string): Change[] {
  const out: Change[] = []
  for (const s of draft.statuses) {
    const was = wf.statuses.find((x) => x.code === s.code)
    if (!was) continue
    if (s.needsReason !== was.needsReason) out.push({ stage: null, text: `${s.name} will ${s.needsReason ? 'ask for a reason' : 'no longer ask for a reason'}.` })
    if (s.waitingOn !== was.waitingOn) out.push({ stage: null, text: `${s.name} will say it waits on ${WAITS_ON[s.waitingOn ?? 'none']}.` })
    if (s.retired !== was.retired)
      out.push({ stage: null, text: s.retired ? `${s.name} is retired: nobody can set it, and orders on it stay until lifted.` : `${s.name} comes back and can be set again.` })
  }
  for (const stage of STAGE_CODES) {
    const at = stageTitle(stage)
    for (const s of draft.statuses) {
      const now = draft.waits[stage]?.[s.code]
      if (now === wf.waits[stage]?.[s.code]) continue
      out.push({
        stage,
        text:
          now === 'holder'
            ? `At ${at}, the person holding the order may put it on ${s.name}; it comes back to ${at}.`
            : now === 'department'
              ? `At ${at}, anyone in a department that works ${at} may put the order on ${s.name}.`
              : `At ${at}, only a lead may put an order on ${s.name}.`,
      })
    }
    const depts = new Set([...draft.access, ...wf.access].filter((a) => a.stage === stage).map((a) => a.department))
    for (const d of depts) {
      const now = draft.access.find((a) => a.stage === stage && a.department === d)?.access
      const was = wf.access.find((a) => a.stage === stage && a.department === d)?.access
      if (now === was) continue
      const name = deptName(d)
      out.push({
        stage,
        text:
          now === 'works'
            ? `${name} people can be given ${at} work.`
            : now === 'sees'
              ? `${name} people see orders at ${at} and follow who works them, but are not given them.`
              : `${name} people no longer ${was === 'works' ? 'work' : 'see'} ${at}.`,
      })
    }
  }
  draft.scale.forEach((w, i) => {
    if (w !== wf.scale[i]) out.push({ stage: null, text: `QC score ${i + 1} will read “${w}”.` })
  })
  return out
}

export const renames = (draft: Record<string, string>, saved: readonly { concept: string; name: string }[]): string[] =>
  saved.flatMap((r) => {
    const now = draft[r.concept]
    return now !== undefined && now !== r.name ? [`“${r.name}” will read “${now.trim() || '(empty)'}” on every screen, report and export.`] : []
  })
