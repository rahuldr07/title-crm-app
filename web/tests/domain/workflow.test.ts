import { afterEach, describe, expect, it } from 'vitest'
import { seedRules } from '@/domain/company/workflowBook'
import { currentWorkflow, waitsAt, worksOf, type Workflow } from '@/domain/company/workflow'
import { workflowFrom } from '@/domain/company/workflow.map'
import { WorkflowOut, type WireWorkflow } from '@/domain/company/workflow.api'
import { retireStatus } from '@/domain/company/statuses'
import { nextStep } from '@/domain/orders/nextStep'
import { SATHYA, orderAt, viewer, NOW } from './stepOrder'

const HOLDER = { holds: true, works: true, lead: false }
const FIVE = ['doc_req', 'hold', 'fee_approval', 'eff_date', 'clarification']

const retire = (wf: Workflow, code: string): Workflow => ({ ...wf, statuses: wf.statuses.map((s) => (s.code === code ? { ...s, retired: true } : s)) })

const status = (id: string, code: string, name: string, waiting_on: 'client' | 'county' | 'lead') => ({
  id,
  code,
  name,
  needs_reason: true,
  pauses_clock: true,
  waiting_on,
  retired: false,
})

const WIRE: WireWorkflow = {
  version: 3,
  statuses: [
    status('u1', 'doc_req', 'Doc Req', 'client'),
    status('u2', 'hold', 'Hold', 'lead'),
    status('u3', 'fee_approval', 'Fee Approval', 'client'),
    status('u4', 'eff_date', 'Eff Date', 'county'),
    status('u5', 'clarification', 'Clarification', 'client'),
  ],
  waits: (['search', 'search_qc'] as const).flatMap((stage) => FIVE.map((s) => ({ status: s, stage, who: 'holder' as const }))),
  access: [
    { stage: 'search', department_id: 'search', access: 'works' },
    { stage: 'search_qc', department_id: 'sqc', access: 'works' },
    { stage: 'typing', department_id: 'typing', access: 'works' },
    { stage: 'typing_qc', department_id: 'tqc', access: 'works' },
    { stage: 'rts', department_id: 'rts', access: 'works' },
    { stage: 'search', department_id: 'sqc', access: 'sees' },
    { stage: 'typing', department_id: 'tqc', access: 'sees' },
  ],
  scale: ['Critical', 'Non critical', 'MIS', 'Average', 'Good'],
}

afterEach(() => seedRules.reset())

describe('the workflow reader', () => {
  it('the seed gives Search holders the five statuses', () => {
    expect(waitsAt(currentWorkflow(), 'search', HOLDER)).toEqual(FIVE)
  })

  it('Typing holders get none', () => {
    expect(waitsAt(currentWorkflow(), 'typing', HOLDER)).toEqual([])
  })

  it('a lead gets every active status at RTS', () => {
    expect(waitsAt(currentWorkflow(), 'rts', { holds: false, works: false, lead: true })).toEqual(FIVE)
  })

  it('a retired status is never offered', () => {
    const wf = retire(currentWorkflow(), 'hold')
    expect(waitsAt(wf, 'search', HOLDER)).toEqual(['doc_req', 'fee_approval', 'eff_date', 'clarification'])
    expect(waitsAt(wf, 'rts', { holds: false, works: false, lead: true })).not.toContain('hold')
  })

  it('a Department cell needs works, not holds', () => {
    const wf: Workflow = { ...currentWorkflow(), waits: { typing: { hold: 'department' } } }
    expect(waitsAt(wf, 'typing', { holds: true, works: false, lead: false })).toEqual([])
    expect(waitsAt(wf, 'typing', { holds: false, works: true, lead: false })).toEqual(['hold'])
  })

  it('the server answer maps to the same shape', () => {
    const { version: _v, server: _s, ...mapped } = workflowFrom(WIRE)
    const { version: _sv, server: _ss, ...seed } = currentWorkflow()
    expect(mapped).toEqual(seed)
    expect(workflowFrom(WIRE)).toMatchObject({ version: 3, server: true })
    expect(currentWorkflow().server).toBe(false)
  })

  it('a department works the stages the access grid gives it', () => {
    expect([...worksOf(currentWorkflow(), ['sqc'])]).toEqual(['search_qc'])
    expect([...worksOf(currentWorkflow(), ['search', 'tqc'])].sort()).toEqual(['search', 'typing_qc'])
  })

  it('nextStep offers the waits in the statuses order, retired ones left out', () => {
    const o = orderAt('search', { holder: SATHYA })
    const wf = retire(currentWorkflow(), 'eff_date')
    const codes = nextStep(o, viewer(SATHYA), NOW, { waits: wf.waits, statuses: wf.statuses }).actions.find((a) => a.key === 'wait')?.codes
    expect(codes).toEqual(['doc_req', 'hold', 'fee_approval', 'clarification'])
  })

  it('the schema reads a status with no waiting-on and a retired one', () => {
    const wire = { ...WIRE, statuses: [{ ...status('u9', 'eff_date', 'Eff Date', 'county'), waiting_on: null, retired: true }] }
    const parsed = WorkflowOut.parse(wire)
    expect(parsed.statuses[0]).toMatchObject({ waiting_on: null, retired: true })
    expect(workflowFrom(parsed).statuses[0]).toMatchObject({ waitingOn: null, retired: true })
    expect(() => WorkflowOut.parse({ ...WIRE, scale: undefined })).toThrow()
  })

  it('a status removed in Company is retired on the seed and keeps its name', () => {
    expect(retireStatus({ id: 'hw', r: 'admin' }, 'docreq', true)).toBeNull()
    const wf = currentWorkflow()
    expect(wf.statuses.find((s) => s.code === 'doc_req')).toMatchObject({ name: 'Doc Req', retired: true })
    expect(waitsAt(wf, 'search', HOLDER)).not.toContain('doc_req')
  })
})
