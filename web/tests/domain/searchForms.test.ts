import { describe, expect, it } from 'vitest'
import { searchRows, typeRows, type OrderForm } from '@/domain/intake/searchForms'

const form = (over: Partial<OrderForm>): OrderForm => ({
  client: null,
  file: null,
  product: null,
  due: null,
  address: null,
  county: null,
  parcel: null,
  sellers: [],
  buyers: [],
  readings: {},
  instructions: [],
  legal_description: null,
  lender: null,
  former_names: [],
  revised: null,
  received: '3 Aug 2026',
  effective: null,
  ...over,
})

const searched = (o: OrderForm, key: string) => searchRows(o).find((r) => r.key === key)?.values

describe('the searcher’s names', () => {
  it('turns every name into LAST, FIRST, or keeps a company as written', () => {
    const sellers = ['Estate of Walter P. Nunn', 'Anita R. Desai-Kapoor', "Margaret O'Donnell", 'John A. Smith Jr.', 'First Sample Bank', 'Hale Family Trust', 'Robert T. Hale']
    expect(searched(form({ sellers }), 'names')).toEqual([
      { text: 'NUNN, WALTER P', note: 'estate' },
      { text: 'DESAI-KAPOOR, ANITA R', note: null },
      { text: "O'DONNELL, MARGARET", note: null },
      { text: 'SMITH, JOHN A JR', note: null },
      { text: 'FIRST SAMPLE BANK', note: null },
      { text: 'HALE FAMILY TRUST', note: null },
      { text: 'HALE, ROBERT T', note: null },
    ])
  })

  it('keeps a particle with the last name and reads a name already written last first', () => {
    const sellers = ['Mary St. John', 'Ludwig van Beethoven', 'Smith, John']
    expect(searched(form({ sellers }), 'names')?.map((v) => v.text)).toEqual(['ST JOHN, MARY', 'VAN BEETHOVEN, LUDWIG', 'SMITH, JOHN'])
  })

  it('splits a joined list and adds former names', () => {
    const values = searched(form({ sellers: ['Robert T. Hale; Linda M. Hale'], former_names: ['Linda M. Brennan'] }), 'names')
    expect(values).toEqual([
      { text: 'HALE, ROBERT T', note: null },
      { text: 'HALE, LINDA M', note: null },
      { text: 'BRENNAN, LINDA M', note: 'former name' },
    ])
  })
})

describe('the searcher’s other forms', () => {
  it('gives a parcel with and without its dashes and a street alone', () => {
    const o = form({ parcel: '07-032.20-118', address: '1204 Oak Lane, Wilmington, DE 19803' })
    expect(searched(o, 'parcel')).toEqual([
      { text: '07-032.20-118', note: null },
      { text: '0703220118', note: 'no dashes' },
    ])
    expect(searched(form({ parcel: 'KILL120045' }), 'parcel')).toEqual([{ text: 'KILL120045', note: null }])
    expect(searched(o, 'address')).toEqual([
      { text: '1204 Oak Lane', note: null },
      { text: '1204 Oak Lane, Wilmington, DE 19803', note: 'full' },
    ])
  })

  it('leaves out what was not given', () => {
    expect(searchRows(form({})).map((r) => r.key)).toEqual([])
    expect(typeRows(form({ sellers: ['Robert T. Hale', 'Linda M. Hale', 'Ann Hale'] })).map((r) => [r.key, r.values[0]?.text])).toEqual([['sellers', 'Robert T. Hale, Linda M. Hale and Ann Hale']])
  })
})
