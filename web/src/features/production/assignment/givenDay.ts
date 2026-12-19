import { ASSIGN_STAGES } from '@/data/org'
import type { Dept, Person, Rule } from '@/data/types'
import type { WireGiven, WireStep } from '@/domain/assignment/giveOut.api'
import type { TraceStep } from '@/domain/assignment/narrow'
import type { EditedOrder } from '@/domain/orders/orders'
import { iso } from '@/shared/lib/format'
import { zoneOffset } from '@/shared/lib/ist'

type Row = WireGiven['rows'][number]

const WIRE_STAGE: Record<string, Row['stage']> = { Search: 'search', 'Search QC': 'search_qc', Typing: 'typing', 'Typing QC': 'typing_qc', RTS: 'rts' }

const SEED_STAGE = new Map(Object.entries(WIRE_STAGE).map(([seed, wire]) => [wire as string, seed]))

export const seedStageOf = (wire: string): string | undefined => SEED_STAGE.get(wire)

const BUILTIN: Record<string, string> = { r1: 'department', r7: 'product', r2: 'availability', r3: 'target', r4: 'self_review', r8: 'emptiest' }

interface SeedPlan {
  o: { id: string }
  stage: string
  who: string
  trace: readonly TraceStep[]
}

export interface SeedGivenInput {
  day: string
  zone: string
  orders: readonly EditedOrder[]
  plan: readonly SeedPlan[]
  staff: readonly Person[]
  depts: readonly Dept[]
  rules: readonly Pick<Rule, 'id' | 'n'>[]
  loads: Readonly<Record<string, { load: number }>>
  clientName: (code: string) => string
  productName: (code: string) => string
  stageName: (stage: string) => string
  levelOf: (id: string) => string | null
}

const pad = (n: number) => String(n).padStart(2, '0')

const placedAt = (day: string, at: Date, zone: string): string => {
  const clock = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  return `${day}T${clock}:00${zoneOffset(day, clock, zone)}`
}

const wireTrace = (trace: readonly TraceStep[], rules: SeedGivenInput['rules']): WireStep[] =>
  trace.map((t) => {
    const builtin = BUILTIN[t.r]
    const name = rules.find((r) => r.id === t.r)?.n
    return { rule: builtin ?? (name ? `rule:${name}` : t.r), left: t.left, note: t.note }
  })

export function seedGiven(input: SeedGivenInput): WireGiven {
  const { day, depts } = input
  const people = new Map(input.staff.map((p) => [p.id, p]))
  const planned = new Map(input.plan.map((a) => [`${a.o.id}:${a.stage}`, a]))
  const deptOf = (stage: string) => {
    const at = depts.findIndex((d) => d.n === stage)
    return { id: depts[at]?.id ?? stage, order: at >= 0 ? at : depts.length + ASSIGN_STAGES.indexOf(stage) }
  }
  const rows: Row[] = input.orders
    .filter((o) => o.stt !== 'canc' && iso(o.recv) === day)
    .flatMap((o) =>
      ASSIGN_STAGES.flatMap((stage): Row[] => {
        const who = o.a[stage]
        const person = who ? people.get(who) : undefined
        const wire = WIRE_STAGE[stage]
        if (!who || !person || !wire) return []
        const plan = planned.get(`${o.id}:${stage}`)
        const auto = !plan || plan.who === who
        const trace = auto && plan ? wireTrace(plan.trace, input.rules) : []
        const dept = deptOf(stage)
        return [
          {
            order_id: o.id,
            number: o.id,
            client_name: input.clientName(o.cl),
            product_name: input.productName(o.pr),
            tier: o.tier ?? 'standard',
            due_at: o.due.toISOString(),
            stage: wire,
            department_id: dept.id,
            department_name: input.stageName(stage),
            department_order: dept.order,
            person_id: who,
            person_name: person.n,
            level_name: input.levelOf(who),
            source: auto ? 'auto' : 'manual',
            placed_by_name: null,
            placed_at: placedAt(day, o.recv, input.zone),
            reason: trace.findLast((t) => t.rule === 'emptiest')?.note ?? null,
            trace,
          },
        ]
      }),
    )
    .sort((a, b) => a.placed_at.localeCompare(b.placed_at) || a.number.localeCompare(b.number) || a.department_order - b.department_order)
  const count = new Map<string, number>()
  for (const r of rows) count.set(r.person_id, (count.get(r.person_id) ?? 0) + 1)
  return {
    day,
    rows,
    people: [...count].flatMap(([id, n]) => {
      const p = people.get(id)
      return p
        ? [{ person_id: id, staff_member_id: id, person_name: p.n, level_name: input.levelOf(id), count: n, load: input.loads[id]?.load ?? n, target: p.cap > 0 ? p.cap : null }]
        : []
    }),
  }
}
