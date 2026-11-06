import { ENGINE, RULES } from '@/data/org'
import { useStore } from '@/shared/lib/store'
import { persistedStore } from '@/shared/lib/persisted'
import { refusal, type Actor } from '@/domain/auth/permissions'
import { removeProblem, ruleProblem, toggleProblem, type RuleDraft } from './ruleText'
import type { EngineConfig, Rule } from '@/data/types'

interface RuleBook {
  rules: Rule[]
  engine: EngineConfig
}

const store = persistedStore<RuleBook>('assign-rules', { rules: RULES, engine: ENGINE })

const RULE_EDITOR = 'assign'

export const currentRules = (): Rule[] => store.get().rules
export const useRuleBook = (): RuleBook => useStore(store)

const TARGET_RULE = 'r3'

export const targetRuleOn = (): boolean => currentRules().find((r) => r.id === TARGET_RULE)?.on === true

const refusedFor = (actor: Actor) => refusal(actor, RULE_EDITOR, 'Changing the assignment rules')

export const insertAt = (rules: readonly Rule[]): number => {
  const i = rules.findIndex((x) => x.k === 'prefer')
  return i < 0 ? rules.length : i
}

export function toggleRule(actor: Actor, id: string): string | null {
  const refused = refusedFor(actor)
  if (refused) return refused
  const r = currentRules().find((x) => x.id === id)
  if (!r) return 'That rule is no longer in the list.'
  const locked = toggleProblem(r)
  if (locked) return locked
  store.update((s) => ({ ...s, rules: s.rules.map((x) => (x.id === id ? { ...x, on: !x.on } : x)) }))
  return null
}

export function saveRule(actor: Actor, draft: RuleDraft, id: string | null): string | null {
  const refused = refusedFor(actor) ?? ruleProblem(draft, currentRules(), id)
  if (refused) return refused
  const existing = id ? currentRules().find((x) => x.id === id) : undefined
  const n = draft.n.trim()
  if (existing) {
    const { when: _when, then: _then, ...kept } = existing
    const next: Rule = existing.lock
      ? { ...existing, n, cond: draft.cond, pool: draft.pool }
      : { ...kept, n, k: draft.k, on: draft.on, cond: draft.cond, pool: draft.pool }
    store.update((s) => ({ ...s, rules: s.rules.map((x) => (x.id === existing.id ? next : x)) }))
    return null
  }
  const rules = [...currentRules()]
  rules.splice(insertAt(rules), 0, {
    id: `ru${rules.length}${n.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}`,
    n,
    k: draft.k,
    on: draft.on,
    cond: draft.cond,
    pool: draft.pool,
  })
  store.update((s) => ({ ...s, rules }))
  return null
}

export function removeRule(actor: Actor, id: string): string | null {
  const refused = refusedFor(actor)
  if (refused) return refused
  const gone = currentRules().find((x) => x.id === id)
  if (!gone) return 'That rule is no longer in the list.'
  const kept = removeProblem(gone)
  if (kept) return kept
  store.update((s) => ({ ...s, rules: s.rules.filter((x) => x.id !== id) }))
  return null
}

export function setEngine<K extends keyof EngineConfig>(actor: Actor, k: K, v: EngineConfig[K]): string | null {
  const refused = refusedFor(actor)
  if (refused) return refused
  store.update((s) => ({ ...s, engine: { ...s.engine, [k]: v } }))
  return null
}

export function moveProblem(rules: readonly Rule[], id: string, by: -1 | 1): string | null {
  const i = rules.findIndex((x) => x.id === id)
  const r = rules[i]
  if (!r) return 'That rule is no longer in the list.'
  if (r.lock) return `${r.n} is locked, so it keeps its place.`
  const other = rules[i + by]
  if (!other) return `${r.n} is already ${by < 0 ? 'first' : 'last'}.`
  if (other.lock) return `${other.n} is locked, so ${r.n} cannot move past it.`
  return null
}

export function moveRule(actor: Actor, id: string, by: -1 | 1): string | null {
  const refused = refusedFor(actor) ?? moveProblem(currentRules(), id, by)
  if (refused) return refused
  store.update((s) => {
    const rules = [...s.rules]
    const i = rules.findIndex((x) => x.id === id)
    const [r] = rules.splice(i, 1)
    if (r) rules.splice(i + by, 0, r)
    return { ...s, rules }
  })
  return null
}
