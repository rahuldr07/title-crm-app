import { makeDay } from '@/domain/assignment/day'
import { defaultContext, narrowPool, wouldSelfReview } from '@/domain/assignment/narrow'
import { currentCoverage } from '@/domain/assignment/levels'
import { currentLeave } from '@/domain/leave/leaveStore'
import { ASSIGN_STAGES, PAIRS } from '@/data/org'
import { DEFECTS, diverge, emit, day, type Case } from './lib'
import { holders as selfReview } from './reference'

export function exportAssignment(): void {
  const cx = defaultContext()
  const cov = currentCoverage()
  const people = cx.staff.map((s, position) => {
    const c = cov.covOf(s.id)
    return {
      id: s.id,
      name: s.n,
      departments: s.dep,
      cap: s.cap,
      open: s.open,
      available: s.avail === 'ok' && s.active !== false,
      position,
      states: c.states,
      counties: c.counties ?? {},
      products: c.products,
    }
  })
  const leave = currentLeave()
    .filter((l) => l.st === 'approved')
    .map((l) => ({ person: l.who, from: day(l.from), to: day(l.to) }))
  const rules = cx.rules.map((r) => ({ id: r.id, name: r.n, kind: r.k, on: r.on, cond: r.cond ?? null, pool: r.pool ?? null }))

  const cases: Case[] = []
  let n = 0
  for (const bucket of makeDay()) {
    const load: Record<string, number> = {}
    cx.staff.forEach((s) => (load[s.id] = s.open))
    for (const slot of bucket.arrivals)
      for (const o of slot.orders) {
        n++
        const taken: Record<string, string> = {}
        for (const stage of ASSIGN_STAGES) {
          const before = { ...load }
          const r = narrowPool(o, stage, { ctx: cx, load, taken, on: o.recv })
          if (n % 2 === 0)
            cases.push({
              id: `${o.id}/${stage}`,
              input: {
                day: day(o.recv),
                stage,
                product: o.pr,
                state: o.st,
                county: o.co,
                loads: Object.fromEntries(Object.entries(before).filter(([, v]) => v > 0)),
                holders: { ...taken },
              },
              output: r.pick ? { pick: r.pick.id } : { stop: r.stop?.why ?? null },
            })
          if (r.pick) {
            load[r.pick.id] = (load[r.pick.id] ?? 0) + 1
            taken[stage] = r.pick.id
          }
        }
      }
  }
  emit('assignment/narrow_pool', { fixture: { people, leave, rules, pairs: PAIRS }, cases })

  const review: Case[] = []
  for (const stage of ['Search', 'Search QC', 'Typing', 'Typing QC', 'RTS'])
    for (const held of [{}, { Search: 'a' }, { Typing: 'a' }, { 'Search QC': 'a' }, { 'Typing QC': 'a' }, { Search: 'b', Typing: 'a' }])
      review.push(
        diverge(
          {
            id: `${stage}/${JSON.stringify(held)}`,
            input: { stage, holders: held, person: 'a' },
            output: wouldSelfReview(held, stage, 'a'),
          },
          selfReview(stage, held, 'a', PAIRS),
          DEFECTS.selfReview,
        ),
      )
  emit('assignment/self_review', { cases: review })
}
