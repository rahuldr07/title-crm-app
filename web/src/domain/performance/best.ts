import { ASSIGN_STAGES } from '@/data/org'
import type { Person } from '@/data/types'
import { isClosed, rankRows, recordOf, scoreOf, type Book, type PerfRecord } from './perfModel'

export interface Member {
  id: string
  n: string
  stage: string
}

export interface Winner {
  m: Member
  r: PerfRecord
  score: number
  month: string
}

export const membersOf = (staff: readonly Pick<Person, 'id' | 'n' | 'dep' | 'active'>[]): Member[] =>
  staff.flatMap((p) => {
    const stage = p.active === false ? undefined : ASSIGN_STAGES.find((s) => p.dep.includes(s))
    return stage ? [{ id: p.id, n: p.n, stage }] : []
  })

export function winnerOf(book: Book, members: readonly Member[], month: string, today: string): Winner | null {
  const rows = members.map((m) => {
    const r = recordOf(book, m.id, m.stage, month, today)
    return { id: m.id, m, r, tie: r.completed, score: scoreOf(r, 'monthly') }
  })
  const top = rankRows(rows)[0]
  return top ? { m: top.row.m, r: top.row.r, score: top.score, month } : null
}

export function lastClosedMonth(book: Book, today: string): string | undefined {
  const months = new Set([...book.values()].flatMap((days) => [...days.keys()].map((d) => d.slice(0, 7))))
  return [...months].filter((m) => isClosed(m, today)).sort().at(-1)
}
