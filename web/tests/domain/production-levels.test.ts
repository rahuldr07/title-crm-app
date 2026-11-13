import { describe, expect, it } from 'vitest'
import { addLevel, currentLevels } from '@/domain/assignment/levels'
import { levelsNoticeTitle } from '@/features/production/assignment/levelsText'

const ADMIN = { id: 'hw', r: 'admin', n: 'Harry Whitfield' }

describe('a new level', () => {
  it('takes the name it is given', () => {
    const r = addLevel(ADMIN, '  Senior searchers ')
    expect(r.refused).toBeNull()
    expect(currentLevels().find((l) => l.id === r.id)?.n).toBe('Senior searchers')
  })
  it('refuses a name another level already has', () => {
    const taken = currentLevels()[0]?.n ?? ''
    expect(addLevel(ADMIN, taken.toUpperCase()).refused).toMatch(/already/)
  })
})

describe('the levels notice', () => {
  it('reports changed coverage as history, in plain words', () => {
    expect(levelsNoticeTitle(0, 0, 8)).toBe('8 people’s product list changed when lists were added')
    expect(levelsNoticeTitle(0, 0, 1)).toBe('1 person’s product list changed when lists were added')
  })
})
