import { afterEach, describe, expect, it } from 'vitest'
import { seedRules } from '@/domain/company/workflowBook'
import { currentWorkflow } from '@/domain/company/workflow'
import { draftRefusal, saveWorkflow } from '@/domain/company/workflowSave'
import { changes, draftOf, setAccess, setStatus, setWait, setWord } from '@/features/configure/company/tabs/workflowDraft'

const ADMIN = { id: 'hw', r: 'admin' }

afterEach(() => seedRules.reset())

describe('the workflow draft', () => {
  it('changes counts each changed cell once', () => {
    const wf = currentWorkflow()
    let d = setWait(draftOf(wf), 'hold', 'typing', 'holder')
    d = setWait(d, 'hold', 'typing', 'department')
    d = setAccess(d, 'search', 'typing', 'sees')
    d = setStatus(d, 'hold', { needsReason: false })
    d = setWord(d, 0, 'Severe')
    expect(changes(d, wf)).toBe(4)
    expect(changes(setWait(d, 'hold', 'typing', null), wf)).toBe(3)
    expect(changes(draftOf(wf), wf)).toBe(0)
  })

  it('removing the last works cell is refused with the stage named', () => {
    const wf = currentWorkflow()
    const d = setAccess(draftOf(wf), 'typing', 'typing', null)
    expect(draftRefusal(d, wf)).toBe('Typing needs at least one department that works it.')
    expect(saveWorkflow(ADMIN, d, wf)).toBe('Typing needs at least one department that works it.')
    expect(draftRefusal(setAccess(d, 'search', 'typing', 'works'), wf)).toBeNull()
  })

  it('a retired status keeps its cells', () => {
    const wf = currentWorkflow()
    const d = setStatus(draftOf(wf), 'eff_date', { retired: true })
    expect(changes(d, wf)).toBe(1)
    expect(saveWorkflow(ADMIN, d, wf)).toBeNull()
    const saved = currentWorkflow()
    expect(saved.statuses.find((s) => s.code === 'eff_date')?.retired).toBe(true)
    expect(saved.waits.search?.eff_date).toBe('holder')
    expect(saved.version).toBe(wf.version + 1)
  })

  it('five words, all different', () => {
    const wf = currentWorkflow()
    expect(draftRefusal(setWord(draftOf(wf), 4, ' critical '), wf)).toBe('The scale needs five different words.')
    expect(draftRefusal(setWord(draftOf(wf), 4, '  '), wf)).toBe('The scale needs five different words.')
    expect(draftRefusal(setWord(draftOf(wf), 4, 'Clean'), wf)).toBeNull()
  })

  it('a status cannot be dropped', () => {
    const wf = currentWorkflow()
    const d = { ...draftOf(wf), statuses: wf.statuses.filter((s) => s.code !== 'hold') }
    expect(draftRefusal(d, wf)).toBe('Hold is missing; retire a status instead of removing it.')
  })
})
