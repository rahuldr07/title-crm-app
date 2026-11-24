import { createElement, Fragment, type ReactNode } from 'react'
import { withoutChip, type Chip, type Reading } from '@/domain/search/searchWords'
import type { PaletteGroup, PaletteView } from '@/shared/ui/Palette'
import { TRIES } from './localSearch'

const PAY_NOTE = createElement('span', null, createElement('b', null, 'Pay, bank and ID details are never in search'), ', for anyone. Your own are under My pay.')

const OFFLINE_NOTE = createElement('span', null, createElement('b', null, 'No internet.'), ' Showing pages, actions and the orders you opened lately on this device. Other orders appear when you are back online.')

const p = (...parts: ReactNode[]) => createElement('p', null, ...parts)

const b = (text: string) => createElement('b', null, text)

const correctedNote = (fixes: readonly { typed: string; read: string }[]): ReactNode =>
  createElement('span', null, 'Showing results for ', ...fixes.flatMap((f, i) => [i ? ', ' : '', b(f.read)]), `. Nothing matches ${fixes.map((f) => `“${f.typed}”`).join(', ')}.`)

export interface BoxView {
  home: readonly PaletteGroup[]
  lead: boolean
  groups: readonly PaletteGroup[]
  terms: readonly string[]
  search: string
  read: Reading
  dropped: boolean
  pending: boolean
  offline: boolean
  corrected: readonly { typed: string; read: string }[]
  relax: readonly { chip: Chip; total: number }[]
  waiting: boolean
  onSearch: (text: string) => void
}

const emptyOf = (v: BoxView): ReactNode =>
  createElement(
    Fragment,
    null,
    p(`Nothing matches “${v.search}” in what you can see`),
    v.relax.some((r) => r.total > 0)
      ? createElement(
          'div',
          { className: 'tf-search__tries' },
          v.relax.filter((r) => r.total > 0).map((r) => createElement('button', { key: r.chip.label, type: 'button', className: 'tf-search__try', onClick: () => v.onSearch(withoutChip(v.search, r.chip)) }, `Without “${r.chip.label}”: ${r.total} result${r.total === 1 ? '' : 's'}`)),
        )
      : null,
    p(b('Looked in:'), ' order numbers, client file numbers, buyers, sellers, addresses, parcels, lenders, counties, client instructions, clients, people, pages and settings.'),
    p(b('Did not look in:'), ' the text of finished reports, email bodies, or anything you may not open.'),
    p('Try one word instead of several, or only the last name.'),
    p(v.lead ? 'Still stuck? Open Orders and filter by date.' : 'Still stuck? Ask your lead.'),
  )

export const viewOf = (v: BoxView): PaletteView => {
  const chips = v.dropped ? [] : v.read.chips
  return {
    chips: chips.map((c) => ({ label: c.label, onRemove: () => v.onSearch(withoutChip(v.search, c)) })),
    words: chips.length ? v.read.rest : '',
    notes: [
      ...(v.offline ? [{ tone: 'info' as const, body: OFFLINE_NOTE }] : []),
      ...(v.corrected.length ? [{ tone: 'info' as const, body: correctedNote(v.corrected) }] : []),
      ...(v.read.sensitive ? [{ tone: 'lock' as const, body: PAY_NOTE }] : []),
    ],
    tries: TRIES(v.lead),
    groups: v.terms.length ? v.groups : v.home,
    pending: v.pending ? 'Looking in orders, people and clients…' : null,
    empty: v.search.trim() && !v.offline ? emptyOf(v) : null,
    marks: v.terms,
    waiting: v.waiting,
  }
}
