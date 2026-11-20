import { describe, expect, it } from 'vitest'
import { returnedNote, sentBackNote } from '@/domain/orders/returned'

const back = { what: 'Moved to Search', by: 'Uma', detail: 'from Search QC · Parcel wrong p2' }

describe('the returned note reads the send-back, not the last event', () => {
  it('keeps the note when placements, charges and edits follow the send-back', () => {
    const events = [
      { what: 'Moved to Search QC', by: 'Pavan', detail: 'from Search' },
      back,
      { what: 'Search unassigned', by: 'system', detail: '' },
      { what: 'Search placed with Pavan', by: 'system', detail: 'auto' },
      { what: 'Charge removed', by: 'Lead', detail: 'Copy fee' },
      { what: 'Order details changed', by: 'Lead', detail: 'parcel number' },
    ]
    expect(sentBackNote(events)).toEqual({ by: 'Uma', text: 'Parcel wrong p2' })
    expect(returnedNote(events, 'Search', 'Search QC')).toEqual({ by: 'Uma', text: 'Parcel wrong p2' })
  })

  it('drops the note once a later move takes the order on', () => {
    const events = [back, { what: 'Search placed with Pavan', by: 'system', detail: '' }, { what: 'Moved to Search QC', by: 'Pavan', detail: 'from Search' }]
    expect(sentBackNote(events)).toBeNull()
    expect(returnedNote(events, 'Search', 'Search QC')).toBeNull()
  })
})
