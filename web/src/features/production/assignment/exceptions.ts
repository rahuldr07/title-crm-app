import { COVSTAGES } from '@/data/org'
import type { Person } from '@/data/types'
import type { Exception } from '@/domain/assignment/engine'
import { covOK } from '@/domain/assignment/ruleText'

export const outsideCoverage = (e: Exception, p: Person): boolean => COVSTAGES.includes(e.stage) && !covOK(p.id, e)

export const exceptionRows = (list: readonly Exception[], everyone: readonly Person[]) =>
  list.map((e) => ({
    e,
    id: `${e.o.id}|${e.stage}`,
    people: everyone
      .filter((s) => s.dep.includes(e.stage) && s.active !== false)
      .sort((a, b) => Number(covOK(b.id, e)) - Number(covOK(a.id, e))),
  }))
