import { describe, expect, it } from 'vitest'
import { CLOCK, NAMING } from '@/data/workflow'
import { DEPTLIST, STATUS } from '@/data/org'
import { clockedStatuses, workflowLine, whereText } from '@/domain/company/workflowLine'
import type { StatusRow } from '@/domain/company/companyStore'

const ROWS: StatusRow[] = Object.entries(STATUS)
const line = (rows = ROWS, depts = DEPTLIST) => workflowLine(rows, depts, NAMING, CLOCK)

describe('workflowLine', () => {
  it('numbers the department stages the way the pipeline does', () => {
    const w = line()
    expect(['search', 'sq', 'typing', 'tqc', 'rts'].map((k) => w[k])).toEqual(
      [1, 2, 3, 4, 5].map((n) => ({ kind: 'step', n, of: 5 })),
    )
  })
  it('ends the main line at the delivered status', () => {
    expect(line().sent).toEqual({ kind: 'end' })
    expect(whereText(line().sent)).toBe('Main line · the end, delivered')
  })
  it('puts a status between stages inside the stage before it', () => {
    const w = line()
    expect(w.wip).toEqual({ kind: 'part', n: 1, stage: 'Search' })
    expect(w.upload).toEqual({ kind: 'part', n: 5, stage: 'RTS' })
  })
  it('puts paused and side-department statuses on an exception branch', () => {
    const w = line()
    for (const k of ['hold', 'docreq', 'fee', 'eff', 'clar']) expect(w[k]).toEqual({ kind: 'branch' })
  })
  it('keeps anything else after the end off the main line', () => {
    expect(line().canc).toEqual({ kind: 'off' })
    expect(line([...ROWS, ['mine', ['Mine', '#000000']]]).mine).toEqual({ kind: 'off' })
  })
  it('follows a reorder rather than a fixed index', () => {
    const rows = ROWS.filter(([k]) => k !== 'sent')
    rows.splice(2, 0, ['sent', ['Sent', '#0F7B4F']])
    const w = line(rows)
    expect(w.sent).toEqual({ kind: 'end' })
    expect(w.sq).toEqual({ kind: 'step', n: 2, of: 5 })
    expect(w.upload).toEqual({ kind: 'off' })
  })
  it('renumbers when a department leaves the pipeline', () => {
    const depts = DEPTLIST.map((d) => (d.id === 'sqc' ? { ...d, auto: false } : d))
    const w = line(ROWS, depts)
    expect(w.sq).toEqual({ kind: 'branch' })
    expect(w.rts).toEqual({ kind: 'step', n: 4, of: 4 })
  })
  it('lists every status an open order can sit in for the clock, and none it has left', () => {
    const names = clockedStatuses(ROWS, line())
    expect(names).toEqual(['Search', 'WIP', 'Search QC', 'Typing', 'Typing QC', 'RTS', 'Upload', 'Hold', 'Doc Req', 'Fee Approval', 'Eff Date', 'Clarification'])
  })
})
