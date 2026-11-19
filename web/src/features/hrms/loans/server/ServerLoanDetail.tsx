import { useParams } from '@tanstack/react-router'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { DataTable } from '@/shared/ui/DataTable'
import { KeyValues } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { Btn } from '@/shared/ui/Button'
import { Banner } from '@/shared/ui/Banner'
import { Fault } from '@/shared/ui/Fault'
import { istStamp } from '@/shared/lib/ist'
import { inr2 } from '@/domain/company/money'
import { useLoansBook } from '@/domain/loans/loansBook'
import { useLoanDetail, useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { eventLabel, KIND_LABEL, MOVE_LABEL, money, movesFor, STATUS_LABEL } from '@/domain/loans/loans.map'
import { useLoanMover } from './ServerLoans'

export function ServerLoanDetail() {
  const { loanId } = useParams({ from: '/me/pay/loans/$loanId' })
  const book = useLoansBook()
  const busy = useLoanWritesPending()
  const [move, fault] = useLoanMover()
  const q = useLoanDetail(loanId, true)
  const d = q.data

  if (q.isError) {
    return (
      <>
        <PageHead parent={{ to: '/me/pay', search: { part: 'loans' }, label: 'Loans & advances' }} title="Loan" />
        <Banner tone="danger" title="This loan could not be read">
          It may not exist, or it is not yours to see. Go back to the list.
        </Banner>
      </>
    )
  }
  if (!d) {
    return (
      <>
        <PageHead parent={{ to: '/me/pay', search: { part: 'loans' }, label: 'Loans & advances' }} title="Loan" />
        <Note top={12}>Loading the loan from the server.</Note>
      </>
    )
  }
  const l = d.loan
  const [label, kind] = STATUS_LABEL[l.status]
  const moves = movesFor(l, book.caps.manage, !book.caps.view)

  return (
    <>
      <PageHead
        parent={{ to: '/me/pay', search: { part: 'loans' }, label: 'Loans & advances' }}
        title={`${KIND_LABEL[l.kind]} for ${l.staff_name}`}
        sub={<Chip kind={kind}>{label}</Chip>}
        actions={
          <>
            {moves.map((m) => (
              <Btn key={m} variant={m === 'approve' || m === 'resume' ? 'primary' : 'outline'} busy={busy} onClick={() => move(l, m)}>
                {MOVE_LABEL[m]}
              </Btn>
            ))}
          </>
        }
      />
      <Fault text={fault} />
      <Card padded>
        <KeyValues
          rows={[
            ['Amount', inr2(money(l.amount))],
            ['Instalment', inr2(money(l.emi))],
            ['Recovered', inr2(money(l.recovered))],
            ['Outstanding', inr2(money(l.outstanding))],
            ['Perquisite over the term', inr2(money(d.perquisite_total))],
            ['Reason', l.note || '—'],
            ['Decision note', l.decision_note ?? '—'],
          ]}
        />
      </Card>
      <Card top={16}>
        <CardHead title="Schedule" />
        <CardBody>
          <DataTable
            noun="instalments"
            min={560}
            cols={[{ l: '#', w: 50, f: 0 }, { l: 'Period', w: 110, f: 0 }, { l: 'Instalment', w: 120, f: 0, num: true }, { l: 'Opening', w: 120, f: 0, num: true }, { l: 'Perquisite', w: 110, f: 0, num: true }, { l: 'Paid', w: 80, f: 0 }]}
            rows={d.schedule.map((r) => ({
              id: String(r.seq),
              c: [{ v: r.seq, mono: true }, { v: r.period, mono: true }, { v: inr2(money(r.amount)), mono: true }, { v: inr2(money(r.opening_balance)), mono: true }, { v: inr2(money(r.perquisite)), mono: true }, { v: r.paid ? 'Paid' : 'Due' }],
            }))}
            emptyText="No schedule yet."
          />
        </CardBody>
      </Card>
      <Card top={16}>
        <CardHead title="Activity" />
        <CardBody>
          <DataTable
            noun="events"
            min={480}
            cols={[{ l: 'When', w: 200, f: 0 }, { l: 'What', w: 120, f: 0 }, { l: 'Note' }]}
            rows={d.events.map((e, i) => ({ id: String(i), c: [{ v: istStamp(e.at) }, { v: eventLabel(e.action) }, { v: e.note ?? '—' }] }))}
            emptyText="Nothing has happened yet."
          />
        </CardBody>
      </Card>
    </>
  )
}
