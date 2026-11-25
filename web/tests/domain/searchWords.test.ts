import { beforeAll, describe, expect, it } from 'vitest'
import { SEP } from '@/domain/orders/facetSep'
import { ordersAddress, readWords, withoutChip, type StageWord } from '@/domain/search/searchWords'
import { setStaffZone } from '@/shared/lib/ist'

const ALL = { pill: 'all', scope: 'all' }

const TODAY = new Date(2026, 10, 23, 12)

const STAGES: StageWord[] = [
  { key: 'search', code: 'search', name: 'Search' },
  { key: 'search_qc', code: 'search_qc', name: 'Search QC' },
  { key: 'typing', code: 'typing', name: 'Typing' },
  { key: 'typing_qc', code: 'typing_qc', name: 'Typing QC' },
]

const NO_TYPING = STAGES.filter((s) => !s.name.startsWith('Typing'))

const read = (text: string, stages = STAGES) => readWords(text, stages, TODAY)

const chips = (text: string, stages = STAGES): string[] => read(text, stages).chips.map((c) => c.label)

beforeAll(() => setStaffZone('Asia/Kolkata'))

describe('the filter words of the search box', () => {
  it.each([
    ['rush', 'Rush', { rush: true }],
    ['urgent', 'Rush', { rush: true }],
    ['late', 'Late', { due: 'late' }],
    ['overdue', 'Late', { due: 'late' }],
    ['today', 'Due today', { due: 'today' }],
    ['due today', 'Due today', { due: 'today' }],
    ['tomorrow', 'Due tomorrow', { due: 'tomorrow' }],
    ['due tomorrow', 'Due tomorrow', { due: 'tomorrow' }],
    ['yesterday', 'Received Sun 22 Nov', { received: 'yesterday' }],
    ['last tuesday', 'Received Tue 17 Nov', { received: 'tue' }],
    ['last tue', 'Received Tue 17 Nov', { received: 'tue' }],
    ['last monday', 'Received Mon 16 Nov', { received: 'mon' }],
    ['mine', 'Mine', { with: 'me' }],
    ['my orders', 'Mine', { with: 'me' }],
    ['my work', 'Mine', { with: 'me' }],
    ['unassigned', 'Unassigned', { with: 'nobody' }],
    ['nobody on it', 'Unassigned', { with: 'nobody' }],
    ['@uma', 'With Uma', { holder: 'uma' }],
    ['in typing', 'In Typing', { stage: ['typing', 'typing_qc'] }],
    ['in search qc', 'In Search QC', { stage: ['search_qc'] }],
  ])('reads %s as the chip %s', (text, label, filters) => {
    const r = read(text)
    expect(r.chips.map((c) => c.label)).toEqual([label])
    expect(r.filters).toEqual(filters)
    expect(r.rest).toBe('')
  })

  it('reads a chip together with the words left over', () => {
    const r = read('rush due today')
    expect(r.chips.map((c) => c.label)).toEqual(['Rush', 'Due today'])
    expect(read('late mark')).toMatchObject({ chips: [{ label: 'Late' }], rest: 'mark' })
  })

  it('drops the filler words and keeps the name words', () => {
    expect(read('that rush order from hale whitlock last tuesday')).toMatchObject({ rest: 'hale whitlock', chips: [{ label: 'Rush' }, { label: 'Received Tue 17 Nov' }] })
  })

  it('reads a stage only when a stage of that name exists', () => {
    expect(chips('in typing', NO_TYPING)).toEqual([])
    expect(chips('in boston in typing')).toEqual(['In Typing'])
    expect(chips('in s')).toEqual([])
  })

  it('does not read a filter word out of the middle of another word', () => {
    expect(read('brushwood rush')).toMatchObject({ chips: [{ label: 'Rush' }], rest: 'brushwood' })
    expect(read('plateau late')).toMatchObject({ chips: [{ label: 'Late' }], rest: 'plateau' })
    expect(chips('last sunset')).toEqual([])
    expect(chips('last monument')).toEqual([])
    expect(chips('john@acme.com')).toEqual([])
  })

  it('searches only the name part of a pay word and flags it', () => {
    const r = read('uma salary')
    expect(r).toMatchObject({ q: 'uma', sensitive: true, chips: [] })
    expect(read('uma').sensitive).toBe(false)
  })

  it('takes a chip back out of the text it came from', () => {
    const [rush] = read('rush due today').chips
    expect(withoutChip('rush due today', rush!)).toBe('due today')
    const [late] = read('late   mark').chips
    expect(withoutChip('late   mark', late!)).toBe('mark')
  })
})

describe('the Orders page address of a reading', () => {
  it('carries each filter that the Orders page has, and names the ones it does not', () => {
    const { search, left } = ordersAddress(read('rush due tomorrow mine'), STAGES)
    expect(search).toEqual({ ...ALL, tier: 'rush', w: 'me' })
    expect(left.map((c) => c.label)).toEqual(['Due tomorrow'])
  })

  it('carries late, today, unassigned and the words that are left', () => {
    expect(ordersAddress(read('late hale'), STAGES).search).toEqual({ ...ALL, dw: 'late', q: 'hale' })
    expect(ordersAddress(read('due today'), STAGES).search).toEqual({ ...ALL, dw: 'today' })
    expect(ordersAddress(read('unassigned'), STAGES).search).toEqual({ ...ALL, w: 'nobody' })
  })

  it('carries a person once the server has named them, and a stage by its key', () => {
    expect(ordersAddress(read('@uma'), STAGES, 'us').search).toEqual({ ...ALL, w: 'us' })
    expect(ordersAddress(read('@uma'), STAGES).left.map((c) => c.label)).toEqual(['With Uma'])
    expect(ordersAddress(read('in typing'), STAGES).search).toEqual({ ...ALL, stage: ['typing', 'typing_qc'].join(SEP) })
  })

  it('leaves out a received day', () => {
    const { search, left } = ordersAddress(read('yesterday'), STAGES)
    expect(search).toEqual(ALL)
    expect(left.map((c) => c.label)).toEqual(['Received Sun 22 Nov'])
  })
})
