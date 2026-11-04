import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, Label } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import type { Person } from '@/data/types'
import { maskAadhaar, maskTail, STATUTORY_WITHHELD } from './personDetail'
import { Note } from '@/shared/ui/Layout'

export function PersonStatutory({ person, maySeePersonal }: { person: Person; maySeePersonal: boolean }) {
  const [shown, setShown] = useState<string[]>([])
  const bank = person.bank?.acct ? `${person.bank.acct} · ${person.bank.ifsc}` : ''
  const rows: [string, string, string][] = [
    ['PAN', person.pan, maskTail(person.pan)],
    ['UAN — provident fund', person.uan, maskTail(person.uan)],
    ['ESIC number', person.esicNo, maskTail(person.esicNo)],
    ['Aadhaar', person.aadhaar, maskAadhaar(person.aadhaar)],
    ['Bank', bank, person.bank?.acct ? `${maskTail(person.bank.acct)} · ${person.bank.ifsc}` : ''],
  ]
  return (
    <Card padded>
      <Label>Statutory</Label>
      {maySeePersonal ? (
        <>
          {rows.map(([label, value, masked], i) => {
            const open = shown.includes(label)
            return (
              <DetailRow
                key={label}
                gap={14}
                center
                last={i === rows.length - 1}
                label={label}
                value={
                  value ? (
                    <span className="flex items-center gap-2">
                      <b className="font-mono tabular-nums">{open ? value : masked}</b>
                      <Btn
                        variant="outline"
                        size="sm"
                        aria-label={`${open ? 'Hide' : 'Show'} ${label}`}
                        onClick={() => setShown(open ? shown.filter((x) => x !== label) : [...shown, label])}
                      >
                        {open ? 'Hide' : 'Show'}
                      </Btn>
                    </span>
                  ) : (
                    <span className="text-destructive-strong">not on record</span>
                  )
                }
              />
            )
          })}
          <Note top={10}>
            Every identifier shows its last four by default. Anything more should be a deliberate act, and in a real
            deployment a logged one.
          </Note>
        </>
      ) : (
        <Note margin="10px 0 0">{STATUTORY_WITHHELD}</Note>
      )}
    </Card>
  )
}
