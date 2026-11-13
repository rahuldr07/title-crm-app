import { COVSTAGES } from '@/data/org'
import { PRODUCTS } from '@/data/catalog'
import type { Coverage, Level, Person } from '@/data/types'
import { listOf } from '@/shared/lib/format'

const NOLIMIT: Level = { id: '', n: '', note: '', states: 'all', counties: {}, products: 'all' }

export const covWord = (c: Coverage): string =>
  c.products === 'all' ? 'every product' : `${c.products.length} product${c.products.length === 1 ? '' : 's'}`

export interface LevelMove {
  id: string
  n: string
  before: string
  after: string
  lvl: string
}

export function levelMoves(
  prior: Record<string, Coverage>,
  levelOf: (id: string) => Level | null,
  people: { id: string; n: string }[],
): LevelMove[] {
  const out: LevelMove[] = []
  for (const p of people) {
    const had = prior[p.id]
    const now = levelOf(p.id)
    if (!had || !now) continue
    const before = covWord(had)
    const after = covWord(now)
    if (before !== after) out.push({ id: p.id, n: p.n, before, after, lvl: now.n })
  }
  return out
}

export interface Gap {
  stage: string
  pr: string
}

export function makeCoverage(
  levels: Level[],
  personLevel: (id: string) => string | null,
  staff: Person[],
) {
  const levelOf = (id: string): Level | null => {
    const lid = personLevel(id)
    return lid ? (levels.find((l) => l.id === lid) ?? null) : null
  }
  const covOf = (id: string): Level => levelOf(id) ?? NOLIMIT

  const coversProduct = (id: string, pr: string): boolean => {
    const c = covOf(id)
    return c.products === 'all' || c.products.includes(pr)
  }

  const onLevel = (lid: string) =>
    staff.filter((s) => personLevel(s.id) === lid && s.active !== false && s.dep.some((d) => COVSTAGES.includes(d)))

  const levelSentence = (l: Level): string =>
    l.products === 'all'
      ? 'Every product.'
      : l.products.length
        ? `${listOf(l.products)}.`
        : 'No products ticked, so nobody on this list can be given a search.'

  function coverageGaps(): Gap[] {
    const out: Gap[] = []
    for (const stage of COVSTAGES) {
      const dept = staff.filter((s) => s.dep.includes(stage) && s.active !== false)
      for (const pr of PRODUCTS) if (!dept.some((s) => coversProduct(s.id, pr.id))) out.push({ stage, pr: pr.id })
    }
    return out
  }

  return {
    levelOf,
    covOf,
    coversProduct,
    onLevel,
    levelSentence,
    coverageGaps,
  }
}

