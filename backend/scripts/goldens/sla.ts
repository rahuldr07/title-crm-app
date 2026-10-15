import { SLA, BUDGET } from '@/data/budget'
import { companyStore } from '@/domain/company/companyStore'
import { dueFor, sharesFor, slaRuleFor, stageWindows } from '@/domain/assignment/sla'
import { PRODUCTS } from '@/data/catalog'
import { DEFECTS, diverge, emit, type Case } from './lib'
import { promise as promiseRef, tierHours } from './reference'

const CLIENTS = ['MGR', 'CSS', 'NJ', 'Morris James', 'NTC']
const DEFAULT = { cl: '—  (default)', pr: 'Any', h: 24 }

const withRules = (rules: typeof SLA) => companyStore.update((c) => ({ ...c, sla: rules }))

export function exportSla(): void {
  const variants: Record<string, typeof SLA> = {
    seed: SLA,
    product_default: [...SLA.slice(0, -1), { cl: '—  (default)', pr: '20Y', h: 72 }, { cl: '—  (default)', pr: '40Y', h: 96 }, DEFAULT],
    client_any_only: [{ cl: 'MGR', pr: 'Any', h: 12 }, { cl: 'MGR', pr: 'LIEN', h: 6 }, DEFAULT],
  }
  const promise: Case[] = []
  const ref = promiseRef
  for (const [name, rules] of Object.entries(variants)) {
    withRules(rules)
    for (const client of CLIENTS)
      for (const product of ['Any', ...PRODUCTS.map((p) => p.id)]) {
        const c: Case = {
          id: `${name}/${client}/${product}`,
          input: { rules, client, product },
          output: slaRuleFor(client, product).h,
        }
        promise.push(diverge(c, ref(rules, client, product), DEFECTS.defaultRow))
      }
  }
  withRules(SLA)
  emit('sla/promise_hours', { cases: promise })

  const tiers: Case[] = []
  for (const base of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 18, 24, 30, 36, 48, 72, 96, 168, 336]) {
    withRules([{ cl: '—  (default)', pr: 'Any', h: base }])
    for (const tier of ['standard', 'priority', 'rush'])
      tiers.push(diverge({ id: `${base}/${tier}`, input: { base, tier }, output: dueFor('X', 'Y', tier).h }, tierHours(base, tier), DEFECTS.tierFloor))
  }
  withRules(SLA)
  emit('sla/tier_hours', { cases: tiers })

  const windows: Case[] = []
  for (const hours of [4, 8, 24, 48, 72])
    for (const buffer of [0, 10, 25, 50])
      for (const [name, shares] of [
        ['base', BUDGET.base],
        ...BUDGET.over.map((o) => [o.pr, o.shares] as const),
      ] as const) {
        windows.push({
          id: `${hours}/${buffer}/${name}`,
          input: { hours, buffer_percent: buffer, shares },
          output: stageWindows(hours, buffer, shares).map((w) => ({
            stage: w.stage,
            span_seconds: Math.round(w.hours * 3600),
            by_seconds: Math.round(w.by * 3600),
          })),
        })
      }
  emit('sla/stage_windows', { cases: windows })

  const shares: Case[] = []
  for (const product of ['Any', ...PRODUCTS.map((p) => p.id)])
    shares.push({ id: product, input: { budget: BUDGET, product }, output: sharesFor(product) })
  emit('sla/shares_for', { cases: shares })
}
