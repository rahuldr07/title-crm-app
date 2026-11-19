import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Btn } from '@/shared/ui/Button'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { DetailRow } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { useSession } from '@/domain/auth/SessionProvider'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useStepUp } from '@/shared/editors/StepUp'
import { fetchPay, revealPay, type PayField } from '@/domain/people/staff.api'
import { PAY_FIELDS, REVEAL_WHY, hide, maskFor, onFile, type Shown } from '@/domain/people/pay'
import { staffRefusal, useStaffBook } from '@/domain/people/staffBook'
import { AppError } from '@/shared/lib/errors'
import { inr } from '@/domain/company/money'
import { fmtUsDate } from '@/shared/lib/format'
import { usDay } from '@/domain/people/staff.map'
import { STATUTORY_WITHHELD } from './personDetail'

export function PersonPay({ personId, maySeePersonal }: { personId: string; maySeePersonal: boolean }) {
  const { account } = useSession()
  const book = useStaffBook()
  const [fault, refuse] = useRefusal()
  const { guard } = useStepUp()
  const [shown, setShown] = useState<Shown>({})
  const [busy, setBusy] = useState<PayField | null>(null)
  const readable = book.caps.viewPay
  const pay = useQuery({
    queryKey: ['staff-pay', account?.account_id, account?.tenant_id, personId],
    queryFn: () => fetchPay(personId),
    enabled: readable,
    retry: false,
    staleTime: 30_000,
  })
  const refusal = staffRefusal('viewPay', 'Showing pay details')

  const reveal = async (field: PayField) => {
    setBusy(field)
    try {
      const done = await guard(REVEAL_WHY, () => revealPay(personId, field), 'Show the detail')
      refuse(null)
      setShown((prev) => ({ ...prev, [field]: done.value }))
    } catch (e) {
      refuse(e instanceof AppError ? e.message : 'Could not show that. Try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card>
      <CardHead title="Pay and identity" actions={<span className="text-13">Hidden until you press Show</span>} />
      <CardBody>
      <Fault text={fault} />
      {!maySeePersonal || !readable ? (
        <Note margin="10px 0 0">{refusal ?? STATUTORY_WITHHELD}</Note>
      ) : pay.isError ? (
        <Note margin="10px 0 0">The pay details could not be read from the server. Reload to try again.</Note>
      ) : !pay.data ? (
        <Note margin="10px 0 0">Loading the pay details.</Note>
      ) : (
        <>
          {PAY_FIELDS.map(({ field, label }, i) => {
            const has = onFile(pay.data, field)
            const value = shown[field]
            return (
              <DetailRow
                key={field}
                gap={14}
                center
                last={i === PAY_FIELDS.length - 1 && !pay.data.bank_ifsc}
                label={label}
                value={
                  <span className="flex items-center gap-2">
                    <b className="font-mono tabular-nums">{!has ? <span className="text-danger-text">not on record</span> : value ?? maskFor(field)}</b>
                    {has && value === undefined ? (
                      <Btn variant="outline" size="sm" busy={busy === field} onClick={() => void reveal(field)} aria-label={`Show ${label}`}>
                        Show
                      </Btn>
                    ) : null}
                    {value !== undefined ? (
                      <Btn variant="outline" size="sm" onClick={() => setShown((prev) => hide(prev, field))} aria-label={`Hide ${label}`}>
                        Hide
                      </Btn>
                    ) : null}
                  </span>
                }
              />
            )
          })}
          {pay.data.bank_ifsc ? <DetailRow gap={14} label="IFSC" value={<span className="font-mono tabular-nums">{pay.data.bank_ifsc}</span>} /> : null}
          {pay.data.bank_account_name ? <DetailRow gap={14} label="Account name" value={pay.data.bank_account_name} /> : null}
          <DetailRow gap={14} label="Tax regime" value={pay.data.tax_regime === 'old' ? 'Old regime' : 'New regime'} />
          <DetailRow
            gap={14}
            label="Annual CTC"
            last
            value={
              <span className="font-mono tabular-nums">
                {inr(Number(pay.data.annual_ctc))}
                {pay.data.ctc_effective_on ? ` · from ${fmtUsDate(usDay(pay.data.ctc_effective_on))}` : ''}
              </span>
            }
          />
          <Note top={10}>
            Each Show asks you to confirm it is you and is written to the company log.
          </Note>
        </>
      )}
      </CardBody>
    </Card>
  )
}
