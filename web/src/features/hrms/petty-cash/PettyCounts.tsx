import type { RefObject } from 'react'
import { Card, Label } from '@/shared/ui/Card'
import { fmtDate } from '@/shared/lib/format'
import { inr } from '@/domain/company/money'
import type { PettyCount, PettyEntry } from '@/data/types'
import { countDrift, expectedAt } from './petty'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'

export function PettyCounts({
  counts,
  entries,
  panelRef,
}: {
  counts: PettyCount[]
  entries: PettyEntry[]
  panelRef: RefObject<HTMLDivElement | null>
}) {
  return (
    <Card padded>
      <div ref={panelRef}>
        <Label>Counts of the box</Label>
        {counts.length ? (
          <List>
            {[...counts]
              .sort((a, b) => b.d.getTime() - a.d.getTime())
              .map((x) => {
                const should = expectedAt(entries, x.d)
                const drift = countDrift(x, entries)
                return (
                  <ListItem
                    key={x.id}
                    icon={<span className={`${drift === 0 ? 'text-success-strong' : 'text-destructive-strong'} text-base`}>{drift === 0 ? '✓' : '⚑'}</span>}
                    title={`${fmtDate(x.d)} — counted ${inr(x.counted)}`}
                    detail={
                      <>
                        Ledger said {inr(should)} · counted by {x.by}
                        <br />
                        {drift === 0 ? (
                          x.note
                        ) : (
                          <span className="text-destructive-strong">
                            {drift > 0 ? 'Over' : 'Short'} by {inr(Math.abs(drift))} — {x.note}
                          </span>
                        )}
                      </>
                    }
                  />
                )
              })}
          </List>
        ) : (
          <Note size="body" margin="10px 0 0">
            Nobody has counted the box yet, so the ledger figure has never been checked against
            what is actually in it.
          </Note>
        )}
        <Note top={12}>
          Counted by somebody other than the person holding the box. A custodian who checks
          their own float is not a control.
        </Note>
      </div>
    </Card>
  )
}
