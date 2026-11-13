import { whoName } from '@/domain/people/roster'
import { stageName } from '@/domain/company/naming'
import { COVSTAGES } from '@/data/org'
import { coversProduct } from './levels'
import { isDuplicateName } from '@/shared/lib/forms'
import type { Exception } from './engine'
import type { Rule, RuleCondition } from '@/data/types'

export const RULE_KIND: Record<Rule['k'], [label: string, chip: 'd' | 'b' | 'r' | 'n', note: string]> = {
  block: ['Leaves out', 'd', 'takes people off the list; if nobody is left the stage stays unassigned'],
  route: ['Only these people', 'b', 'for orders that match, only the people ticked may take it'],
  cover: ['Product list', 'r', 'a searcher only gets the products on their list'],
  prefer: ['Who goes first', 'n', 'only decides who is picked from the people left'],
}

export function ruleWhen(r: Pick<Rule, 'when' | 'cond' | 'stages'>): string {
  if (r.stages?.length) return `stage is ${r.stages.map((s) => stageName(s)).join(' or ')}`
  if (r.when) return r.when
  const c: RuleCondition = r.cond ?? {}
  const bits: string[] = []
  if (c.stage) bits.push(`stage is ${stageName(c.stage)}`)
  if (c.product) bits.push(`product is ${c.product}`)
  if (c.client) bits.push(`client is ${c.client}`)
  return bits.length ? bits.join(' and ') : 'always'
}

export function ruleThen(r: Pick<Rule, 'then' | 'k' | 'pool'>): string {
  if (r.then) return r.then
  if (r.k === 'route') {
    return r.pool?.length
      ? `Only ${r.pool.map(whoName).join(' · ')}`
      : 'Nobody, so every matching order stays unassigned'
  }
  if (r.k === 'block') return r.pool?.length ? `Never ${r.pool.map(whoName).join(' · ')}` : 'Leaves nobody out yet'
  return 'Prefer whoever this matches'
}

type EffectParts = [before: string, emphasis: string, after: string]

export function ruleEffectParts(
  r: Rule,
  fired: number,
  narrowed: number | undefined,
): EffectParts {
  const n = fired.toLocaleString()
  if (r.id === 'r1') {
    const avg = fired ? ((narrowed ?? 0) / fired).toFixed(1) : '0'
    return [`built the pool ${n} times · `, avg, ' candidates on average']
  }
  if (r.k === 'prefer') return [`broke the tie ${n} ${fired === 1 ? 'time' : 'times'}`, '', '']
  if (narrowed === undefined) return [`${n} checks`, '', '']
  if (narrowed === 0)
    return fired ? [`checked ${n} times · `, 'changed nothing', ''] : ['never came up', '', '']
  return [
    'changed the answer ',
    narrowed.toLocaleString(),
    ` ${narrowed === 1 ? 'time' : 'times'} of ${n}`,
  ]
}

const UNREMOVABLE = ['r2', 'r3', 'r5', 'r7']

export const heldOnly = (r: Rule): boolean => (r.k === 'block' || r.k === 'prefer') && !r.lock && !UNREMOVABLE.includes(r.id)

export const toggleProblem = (r: Rule): string | null => (r.lock ? `${r.n} cannot be switched off.` : null)

export const removeProblem = (r: Rule): string | null =>
  r.lock || UNREMOVABLE.includes(r.id) ? `${r.n} cannot be removed — the engine depends on it.` : null

export const covOK = (id: string, e: Exception): boolean =>
  !COVSTAGES.includes(e.stage) || coversProduct(id, e.o.pr)

export interface RuleDraft {
  n: string
  k: Rule['k']
  on: boolean
  cond: RuleCondition
  pool: string[]
}

export function ruleProblem(d: RuleDraft, rules: Rule[], id: string | null): string | null {
  if (!d.n.trim()) {
    return 'A name — it is what appears in the trace when this rule decides something.'
  }
  if (isDuplicateName(rules, d.n, (x) => x.n, (x) => x.id === id)) {
    return `${d.n.trim()} already exists. Two rules with one name makes a trace unreadable.`
  }
  if (!d.pool.length) {
    return d.k === 'block'
      ? 'Nobody is ticked, so this rule would leave nobody out. Tick the people it should skip.'
      : 'Nobody is ticked, so every order this matches would stay unassigned. Tick at least one person.'
  }
  if (!Object.keys(d.cond).length && d.k !== 'prefer') {
    return 'No condition set, so this would apply to every order at every stage. Choose at least a stage, product or client.'
  }
  return null
}
