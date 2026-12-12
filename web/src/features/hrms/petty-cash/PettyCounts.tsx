import type { RefObject } from 'react'
import { useVariant } from '@/shared/lib/appearance'
import { fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import type { PettyCount, PettyEntry } from '@/data/types'
import { DataTable } from '@/shared/ui/DataTable'
import { SectionHead } from '@/shared/ui/PageHead'
import { countDrift, expectedAt, shortWords } from './petty'

export function PettyCounts({
  counts,
  entries,
  panelRef,
}: {
  counts: PettyCount[]
  entries: PettyEntry[]
  panelRef: RefObject<HTMLDivElement | null>
}) {
  const reference = useVariant() === 'reference'
  return (
    <div ref={panelRef} tabIndex={-1}>
      <SectionHead>{reference ? 'Cash count history' : 'Counts of the box'}</SectionHead>
      <DataTable
        noun="counts"
        min={720}
        mobile="cards"
        cols={[
          { l: 'Date (IST)', w: 120, f: 0, card: 'secondary' },
          { l: 'Counted', w: 120, f: 0, num: true },
          { l: 'Ledger', w: 120, f: 0, num: true },
          { l: reference ? 'Cash difference' : 'Short or over', w: 150, f: 0, card: 'primary' },
          { l: 'By', w: 150, f: 0 },
          { l: 'Note' },
        ]}
        rows={[...counts]
          .sort((a, b) => b.d.getTime() - a.d.getTime())
          .map((x) => {
            const short = -countDrift(x, entries)
            return {
              id: x.id,
              c: [
                { v: fmtDate(x.d), small: true, sort: +x.d },
                { v: inr(x.counted), mono: true, sort: x.counted },
                { v: inr(expectedAt(entries, x.d)), mono: true },
                { v: short ? `${shortWords(short)} ${inr(Math.abs(short))}` : 'Matched', bad: short !== 0, sort: short },
                { v: x.by, small: true },
                { v: x.note && x.note !== 'Matched.' ? x.note : '—', small: true },
              ],
            }
          })}
        emptyText={reference ? 'Nobody has counted the cash yet. Count cash to check the records against the box.' : 'Nobody has counted the box yet. Count the box to check the ledger against the cash.'}
      />
    </div>
  )
}
