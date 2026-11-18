import { describe, expect, it } from 'vitest'
import { groupsOf } from '@/shared/lib/groups'

const rows = [
  { id: 'a', s: 'Doc Req' },
  { id: 'b', s: 'Hold' },
  { id: 'c', s: 'Doc Req' },
  { id: 'd', s: undefined },
]

describe('grouping a list under headings', () => {
  it('keeps groups in the order they first appear and items in their own order', () =>
    expect(groupsOf(rows, (r) => r.s).map((g) => [g.key, g.items.map((r) => r.id)])).toEqual([
      ['Doc Req', ['a', 'c']],
      ['Hold', ['b']],
      [undefined, ['d']],
    ]))
  it('is empty for an empty list', () => expect(groupsOf([], () => 'x')).toEqual([]))
})
