import { describe, expect, it } from 'vitest'
import { contentAfter } from '@/shared/lib/tableGrid'

interface N {
  name: string
  shown: boolean
  nextElementSibling: N | null
  parentElement: N | null
}

function tree(spec: string): Record<string, N> {
  const all: Record<string, N> = {}
  for (const line of spec.trim().split('\n')) {
    const [path, flag] = line.trim().split(' ')
    const names = path!.split('/')
    const name = names.at(-1)!
    const parent = names.length > 1 ? all[names.at(-2)!]! : null
    const node: N = { name, shown: flag !== 'hidden', nextElementSibling: null, parentElement: parent }
    const prev = Object.values(all).filter((n) => n.parentElement === parent).at(-1)
    if (prev) prev.nextElementSibling = node
    all[name] = node
  }
  return all
}

const stop = (n: N) => n.name === 'content'
const shows = (n: N) => n.shown

describe('a fill table yields to what follows it', () => {
  it('fills when it is the last thing on the page', () => {
    const t = tree(`content
      content/head
      content/wrap
      content/wrap/table`)
    expect(contentAfter(t.table!, stop, shows)).toBe(false)
  })

  it('stops filling when a sibling follows it', () => {
    const t = tree(`content
      content/table
      content/note`)
    expect(contentAfter(t.table!, stop, shows)).toBe(true)
  })

  it('stops filling when something follows one of its wrappers', () => {
    const t = tree(`content
      content/tab
      content/tab/table
      content/footnote`)
    expect(contentAfter(t.table!, stop, shows)).toBe(true)
  })

  it('ignores what does not show, such as a hidden status line', () => {
    const t = tree(`content
      content/table
      content/status hidden`)
    expect(contentAfter(t.table!, stop, shows)).toBe(false)
  })

  it('does not look past the page content', () => {
    const t = tree(`main
      main/content
      main/content/table
      main/footer`)
    expect(contentAfter(t.table!, stop, shows)).toBe(false)
  })

  it('does not count what comes before it', () => {
    const t = tree(`content
      content/alert
      content/table`)
    expect(contentAfter(t.table!, stop, shows)).toBe(false)
  })
})
