import { describe, expect, it } from 'vitest'
import { sayWhere, tagOf, zoomed, type DocSet, type Target } from '@/shared/lib/docView'

const page = (number: number, scanned: boolean) => ({ id: `p${number}`, number, ratio: 0.77, image: null, thumb: null, scanned, lines: [] })
const set: DocSet = {
  docs: [
    { id: 'form', tab: 'Order form', tag: 'Form', kind: 'form', pages: [page(1, false), page(2, true)], text: [], download: null, note: null },
    { id: 'email', tab: 'Email', tag: 'Email', kind: 'email', pages: [], text: ['Hi'], download: null, note: null },
  ],
  files: [],
}
const at = (over: Partial<Target>): Target => ({ key: 'parcel', label: 'Parcel no.', document: 'form', page: 1, box: [0.1, 0.2, 0.5, 0.25], line: null, ...over })

describe('the document panel', () => {
  it('zooms in steps and stays between 0.7 and 2', () => {
    expect(zoomed(1, 1)).toBe(1.15)
    expect(zoomed(1, -1)).toBe(0.85)
    expect(zoomed(1.95, 1)).toBe(2)
    expect(zoomed(0.75, -1)).toBe(0.7)
  })

  it('says where a detail was read', () => {
    expect(sayWhere(null, set)).toBe('Point at any detail to see where it was read.')
    expect(sayWhere(at({}), set)).toBe('Parcel no. was read from the order form, page 1.')
    expect(sayWhere(at({ box: null }), set)).toBe('Parcel no. was read from the order form, page 1 (the exact line could not be marked).')
    expect(sayWhere(at({ box: null, page: 2 }), set)).toBe('Parcel no. was read from the order form, page 2 (the exact line cannot be marked on a scanned page).')
    expect(sayWhere(at({ document: 'email', page: null, box: null, line: 3 }), set)).toBe('Parcel no. was read from the email.')
    expect(sayWhere(at({ document: '' }), set)).toBe('Parcel no. is not on the form or in the email.')
  })

  it('tags a detail with its document and page', () => {
    expect(tagOf(at({ page: 2 }), set)).toBe('Form p.2')
    expect(tagOf(at({ document: 'email' }), set)).toBe('Email')
    expect(tagOf(at({ document: 'gone' }), set)).toBeNull()
  })
})
