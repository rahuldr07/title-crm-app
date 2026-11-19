import { useState } from 'react'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import type { Person } from '@/data/types'
import { maskTail } from './personDetail'

export function PersonStatutory({ person }: { person: Person }) {
  const [shown, setShown] = useState<string[]>([])
  const bank = person.bank?.acct ? `${person.bank.acct} · ${person.bank.ifsc}` : ''
  const rows: [string, string, string][] = [
    ['PAN', person.pan, maskTail(person.pan)],
    ['UAN (provident fund)', person.uan, maskTail(person.uan)],
    ['ESIC number', person.esicNo, maskTail(person.esicNo)],
    ['Aadhaar', person.aadhaar, maskTail(person.aadhaar)],
    ['Bank', bank, person.bank?.acct ? `${maskTail(person.bank.acct)} · ${person.bank.ifsc}` : ''],
  ]
  return (
    <Card>
      <CardHead title="Pay and identity" actions={<span className="text-13">Hidden until you press Show</span>} />
      <CardBody>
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
                    <span className="text-danger-text">not on record</span>
                  )
                }
              />
            )
          })}
      </CardBody>
    </Card>
  )
}
