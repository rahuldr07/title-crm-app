import { ASSIGN_STAGES } from '@/data/org'
import type { Assignments, Rule } from '@/data/types'
import { narrowPool } from '@/domain/assignment/narrow'
import { dayLoadOf } from '@/domain/orders/dayLoad'
import type { EditedOrder } from '@/domain/orders/orders'
import { currentStaff } from '@/domain/people/roster'

export function planAssignAll(
  o: EditedOrder,
  assign: Assignments,
  rules: readonly Pick<Rule, 'id' | 'n'>[],
  load: Readonly<Record<string, number>> = Object.fromEntries(currentStaff().map((p) => [p.id, dayLoadOf(p).load])),
) {
  const open = ASSIGN_STAGES.filter((g) => !assign[g])
  const taken: Assignments = { ...assign }
  const at: Record<string, number> = { ...load }
  const preview = open.map((stage) => {
    const narrowed = narrowPool(o, stage, { load: at, taken, target: false })
    const person = narrowed.pool[0]
    if (person) {
      taken[stage] = person.id
      at[person.id] = (at[person.id] ?? 0) + 1
    }
    return { stage, person, steps: narrowed.steps }
  })
  const consulted = new Set(preview.flatMap((p) => p.steps.map((s) => s.r)))
  const applied = rules.filter((r) => consulted.has(r.id)).map((r) => r.n)
  return { open, load, taken, preview, applied }
}

export type AssignAllPlan = ReturnType<typeof planAssignAll>
