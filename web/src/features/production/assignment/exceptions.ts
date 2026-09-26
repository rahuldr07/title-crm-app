import { AVAIL } from '@/data/people'
import { COVSTAGES } from '@/data/org'
import type { Person } from '@/data/types'
import type { Exception } from '@/domain/assignment/engine'
import { covOK } from '@/domain/assignment/ruleText'
import { loadOf, type DayLoad } from '@/domain/orders/dayLoad'
import { labelOf } from '@/shared/lib/format'

export const exceptionRows = (
  list: readonly Exception[],
  everyone: readonly Person[],
  loads: Readonly<Record<string, DayLoad>>,
) =>
  list.map((e) => ({
    e,
    id: `${e.o.id}|${e.stage}`,
    options: everyone
      .filter((s) => s.dep.includes(e.stage) && s.active !== false)
      .sort((a, b) => Number(covOK(b.id, e)) - Number(covOK(a.id, e)))
      .map(
        (s) =>
          [
            s.id,
            `${s.n}${COVSTAGES.includes(e.stage) && !covOK(s.id, e) ? ' — outside their coverage' : ''}${
              s.avail !== 'ok' ? ` (${labelOf(AVAIL, s.avail)[0].toLowerCase()})` : ''
            }${loadOf(loads, s.id) >= s.cap ? ' — over target' : ''}`,
          ] as const,
      ),
  }))
