import type { ReactNode } from 'react'
import { useSearch } from '@tanstack/react-router'
import { LoanAskForm } from '@/shared/editors/requests/LoanAskForm'
import { useGo } from '@/shared/hooks/useGo'
import { useOpenFromSearch } from '@/shared/hooks/useOpenFromSearch'
import { blockedBy } from '@/shared/lib/buttonProps'
import { Meter } from '@/shared/ui/Bar'
import { Btn } from '@/shared/ui/Button'
import { Card, CardHead, Label } from '@/shared/ui/Card'
import { KeyValues } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { List, ListItem } from '@/shared/ui/List'
import { RequestCard } from '@/shared/ui/RequestCard'
import { useUi } from '@/shared/ui/UiProvider'
import { askOf, type Ask, type LoanView } from './myPay'

export function useAskLoan(on: boolean, sendLabel = 'Send'): (kind: Ask) => void {
  const go = useGo()
  const { openModal, closeModal, toast } = useUi()
  const raw = useSearch({ from: '/me/pay' }).ask
  const asked = on ? askOf(raw) : undefined
  const open = (kind: Ask) =>
    openModal({
      title: kind === 'loan' ? 'Ask for a loan' : 'Ask for an advance',
      body: (
        <LoanAskForm
          {...(kind === 'advance' ? { kind } : {})}
          sendLabel={sendLabel}
          onDone={() => {
            closeModal()
            toast({ title: 'Request sent' })
          }}
          onCancel={closeModal}
        />
      ),
    })
  useOpenFromSearch(asked, raw, open, () => go({ to: '/me/pay', search: {}, replace: true }))
  return open
}

export function LoanPanel({ loan }: { loan: LoanView }) {
  const go = useGo()
  return (
    <Card padded>
      <Label>{loan.kind} · left to pay</Label>
      <p className="font-mono tabular-nums text-title">{loan.left}</p>
      <Note top={6} bottom={12}>
        of <span className="font-mono tabular-nums">{loan.taken}</span> taken
      </Note>
      <Meter value={loan.paid} max={loan.amount} />
      <div className="mt-4 grid gap-4">
        <KeyValues
          rows={[
            ['Each payslip', <span className="font-mono tabular-nums">{loan.each}</span>],
            ...(loan.paidText ? [['Paid', <span className="font-mono tabular-nums">{loan.paidText}</span>] as [ReactNode, ReactNode]] : []),
            ...(loan.paused ? [['Next due', 'Paused'] as [ReactNode, ReactNode]] : loan.next ? [['Next due', loan.next] as [ReactNode, ReactNode]] : []),
          ]}
        />
        {loan.unread ? <Note>{loan.unread}</Note> : null}
        {loan.rows.length ? (
          <Card outline collapsible defaultOpen={false}>
            <CardHead title="Every instalment" />
            <List bare>
              {loan.rows.map((r) => (
                <ListItem key={r.seq} title={r.due} detail={r.paid ? 'Paid' : loan.paused ? 'Paused' : 'To come'} right={<span className="font-mono tabular-nums">{r.amount}</span>} />
              ))}
            </List>
          </Card>
        ) : null}
        <div>
          <Btn variant="outline" size="sm" onClick={() => go({ to: '/me/pay/loans/$loanId', params: { loanId: loan.id } })}>
            Open the {loan.kind.toLowerCase()}
          </Btn>
        </div>
      </div>
    </Card>
  )
}

export function MyLoans({ children, waiting }: { children?: ReactNode; waiting: readonly { id: string; kind: string; fact: string }[] }) {
  return (
    <>
      {children}
      {waiting.map((w) => (
        <RequestCard key={w.id} kind={w.kind} status={{ kind: 'r', label: 'Waiting for a decision' }} fact={w.fact} />
      ))}
    </>
  )
}

export function AdvanceRow({ limit, refused, ask }: { limit: string | null; refused: string | null; ask: () => void }) {
  return (
    <Card padded>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <b className="font-semibold">Advance</b>
        <span className="min-w-0 flex-1 basis-48">No advance open{limit ? ` · you can ask for up to ${limit}` : ''}</span>
        <Btn variant="outline" size="sm" onClick={ask} {...blockedBy(refused)}>
          Ask for an advance
        </Btn>
      </div>
    </Card>
  )
}
