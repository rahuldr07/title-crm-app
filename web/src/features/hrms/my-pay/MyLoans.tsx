import { useEffect, useRef, type ReactNode } from 'react'
import { useSearch } from '@tanstack/react-router'
import { LoanAskForm } from '@/shared/editors/requests/LoanAskForm'
import { useGo } from '@/shared/hooks/useGo'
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

export function useAskLoan(on: boolean): (kind: Ask) => void {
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
          sendLabel="Send to the company admins"
          onDone={() => {
            closeModal()
            toast({ title: 'Request sent' })
          }}
          onCancel={closeModal}
        />
      ),
    })
  const opened = useRef<Ask | null>(null)
  useEffect(() => {
    if (!asked) {
      opened.current = null
      if (raw !== undefined) go({ to: '/me/pay', search: {}, replace: true })
      return
    }
    if (opened.current === asked) return
    opened.current = asked
    open(asked)
    go({ to: '/me/pay', search: {}, replace: true })
  })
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

export function MyLoans({
  children,
  waiting,
  advance,
}: {
  children?: ReactNode
  waiting: readonly { id: string; kind: string; fact: string }[]
  advance: { text: string; refused: string | null; ask: () => void } | null
}) {
  return (
    <>
      {children}
      {waiting.map((w) => (
        <RequestCard key={w.id} kind={w.kind} status={{ kind: 'r', label: 'Waiting for a decision' }} fact={w.fact} />
      ))}
      {advance ? (
        <Card padded>
          <Label>Advance</Label>
          <p className="text-sm">{advance.text}</p>
          <div className="mt-4">
            <Btn variant="outline" onClick={advance.ask} {...blockedBy(advance.refused)}>
              Ask for an advance
            </Btn>
          </div>
        </Card>
      ) : null}
    </>
  )
}
