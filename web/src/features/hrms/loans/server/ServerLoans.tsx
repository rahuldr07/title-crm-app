import { useState } from 'react'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { Textarea } from '@/shared/ui/Controls'
import { Field, Fields, FormActions } from '@/shared/ui/Form'
import { useGo } from '@/shared/hooks/useGo'
import { useUi } from '@/shared/ui/UiProvider'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Fault } from '@/shared/ui/Fault'
import { inr2 } from '@/domain/company/money'
import { loanRefusal, useLoansBook } from '@/domain/loans/loansBook'
import { useLoanWrites, useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { DECIDED, KIND_LABEL, MOVE_LABEL, money, movesFor, STATUS_LABEL, totalOutstanding } from '@/domain/loans/loans.map'
import type { LoanMove, WireLoan } from '@/domain/loans/loans.api'
import { blockedBy } from '@/shared/lib/buttonProps'

function Why({ title, onSend, onCancel }: { title: string; onSend: (note: string) => Promise<string | null>; onCancel: () => void }) {
  const [note, setNote] = useState('')
  const [fault, setFault] = useState<string | null>(null)
  return (
    <div>
      {fault ? (
        <div role="alert">
          <Banner tone="danger" margin="0 0 12px">
            {fault}
          </Banner>
        </div>
      ) : null}
      <Fields>
        <Field label={title} wide>
          <Textarea label={title} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </Fields>
      <FormActions>
        <Btn variant="outline" onClick={onCancel}>
          Cancel
        </Btn>
        <Btn onClick={() => void onSend(note.trim()).then(setFault)}>Send</Btn>
      </FormActions>
    </div>
  )
}

export function useLoanMover() {
  const writes = useLoanWrites()
  const { openModal, closeModal, toast } = useUi()
  const [fault, refuse] = useRefusal()
  const run = async (loan: WireLoan, move: LoanMove, note?: string): Promise<string | null> => {
    const out = await writes.move(loan.id, move, note)
    if (!out.error) toast({ title: `${KIND_LABEL[loan.kind]} ${DECIDED[move]}`, rec: loan.staff_name })
    return out.error
  }
  const start = (loan: WireLoan, move: LoanMove) => {
    refuse(null)
    if (move === 'reject' || move === 'cancel') {
      openModal({
        title: `${MOVE_LABEL[move]} this ${KIND_LABEL[loan.kind].toLowerCase()}?`,
        body: (
          <Why
            title="Reason (optional)"
            onCancel={closeModal}
            onSend={async (note) => {
              const e = await run(loan, move, note || undefined)
              if (!e) closeModal()
              return e
            }}
          />
        ),
      })
      return
    }
    void run(loan, move).then((e) => void refuse(e))
  }
  return [start, fault] as const
}

export function ServerLoans() {
  const go = useGo()
  const book = useLoansBook()
  const busy = useLoanWritesPending()
  const [move, fault] = useLoanMover()
  const openAmount = totalOutstanding(book.loans)
  const waiting = book.loans.filter((l) => l.status === 'requested')
  const refusal = loanRefusal(book, 'Asking for a loan', 'request')

  const rows: DataRow[] = book.loans.map((l) => {
    const [label, kind] = STATUS_LABEL[l.status]
    const moves = movesFor(l, book.caps.manage, !book.caps.view).filter((m) => m !== 'approve' && m !== 'reject')
    return {
      id: l.id,
      onClick: () => go({ to: '/me/pay/loans/$loanId', params: { loanId: l.id } }),
      c: [
        { v: l.staff_name },
        { v: KIND_LABEL[l.kind] },
        { v: inr2(money(l.amount)), mono: true },
        { v: inr2(money(l.emi)), mono: true },
        { v: inr2(money(l.outstanding)), mono: true },
        { chip: kind, v: label },
        {
          raw: (
            <span className="flex gap-2" onClick={(e) => e.stopPropagation()}>
              {moves.length ? (
                moves.map((m) => (
                  <Btn key={m} size="sm" variant={m === 'resume' ? 'primary' : 'outline'} busy={busy} onClick={() => move(l, m)}>
                    {MOVE_LABEL[m]}
                  </Btn>
                ))
              ) : (
                <Chip kind={kind}>{label}</Chip>
              )}
            </span>
          ),
        },
      ],
    }
  })

  return (
    <>
      <PageHead
        band
        title="Loans & advances"
        sub={`${waiting.length} waiting · ${inr2(openAmount)} outstanding`}
        actions={
          <>
            {book.caps.approve && waiting.length ? (
              <Btn variant="outline" onClick={() => go({ to: '/approvals', search: { kind: 'loan' } })}>
                {waiting.length} to decide in Approvals
              </Btn>
            ) : null}
            <Btn onClick={() => go({ to: '/me/pay', search: { ask: 'loan' } })} {...blockedBy(refusal)}>
              New request
            </Btn>
          </>
        }
        figures={
          <Kpis strip>
            <Kpi title="Outstanding" value={inr2(openAmount)} detail={`${book.loans.filter((l) => l.status === 'active' || l.status === 'paused').length} open`} />
            <Kpi title="Waiting" value={waiting.length} detail={book.caps.approve ? 'for a decision' : 'for a decision by an approver'} />
            {book.settings ? <Kpi title="Longest term" value={`${book.settings.max_months} months`} detail="set by the company" icon="›" hint="The loan and advance policy" onClick={() => go({ to: '/settings/$section', params: { section: 'loans' } })} /> : null}
          </Kpis>
        }
      />
      {book.noRecord ? (
        <Banner tone="warning" title="Your account has no staff record">
          Loans belong to a staff record. A company admin can link one under People, on the person’s page.
        </Banner>
      ) : null}
      {book.unread.length ? (
        <Banner tone="danger" title="Part of loans could not be read from the server">
          {book.unread.join(', ')}. Reload to try again.
        </Banner>
      ) : null}
      <Fault text={fault} />
      <DataTable
        noun="loans"
        min={900}
        mobile="cards"
        cols={[{ l: 'Who', w: 160, f: 0, card: 'primary' }, { l: 'Type', w: 130, f: 0 }, { l: 'Amount', w: 120, f: 0, num: true }, { l: 'EMI', w: 110, f: 0, num: true }, { l: 'Outstanding', w: 130, f: 0, num: true }, { l: 'Status', w: 110, f: 0 }, { l: 'Action', w: 220, f: 0, pin: 'end' }]}
        rows={rows}
        emptyText="No loans or advances yet. New request starts one."
      />
      <Note top={10}>Instalments are taken from payroll by the server. Nobody approves their own request.</Note>
    </>
  )
}
