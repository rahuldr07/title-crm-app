import type { DeptRow } from '@/domain/assignment/workload'
import type { Exception } from '@/domain/assignment/engine'
import { teamLoad, type DayLoad } from '@/domain/orders/dayLoad'

export const deptLoadRows = (
  depts: readonly DeptRow[],
  loads: Readonly<Record<string, DayLoad>>,
  open: readonly Exception[],
) =>
  depts.map((x) => ({
    x,
    used: teamLoad(loads, x.free),
    unplaced: open.filter((e) => e.stage === x.d).length,
  }))

export const capacityWarn = (pct: number, unplaced: number): 'bad' | 'warn' | undefined => (pct > 100 ? 'bad' : pct === 100 && unplaced > 0 ? 'warn' : undefined)

export const thinDepartments = <T extends { auto: boolean; avail: number }>(depts: readonly T[]) =>
  depts.filter((x) => x.auto && x.avail <= 1)
