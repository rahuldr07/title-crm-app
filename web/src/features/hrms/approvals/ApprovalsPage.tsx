import { useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { KIND_LABEL, type ApprovalKind, type ApprovalRow } from '@/domain/approvals/approvals'
import { useApprovals } from '@/domain/approvals/useApprovals'
import { useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { useConfirm } from '@/shared/ui/Confirm'
import { Fault } from '@/shared/ui/Fault'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { ApprovalCard, DecidedRow } from '@/shared/ui/RequestCard'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { Seg } from '@/shared/ui/Tabs'
import { useUi } from '@/shared/ui/UiProvider'
import { ApprovalList, type Outcome } from './ApprovalList'
import { cleanOf, decidedText, kindsIn, waitingText } from './approvalsView'

interface Decided {
  id: string
  outcome: Outcome
  text: string
}

export default function ApprovalsPage() {
  const { authority } = useSession()
  const server = authority === 'server'
  const { waiting, mine, loading, fault } = useApprovals()
  const pending = [useLeaveWritesPending(), useAttendanceWritesPending(), useLoanWritesPending()].some(Boolean)
  const { kind } = useSearch({ from: '/approvals' })
  const go = useGo()
  const ask = useConfirm()
  const { toast } = useUi()
  const [refused, refuse] = useRefusal()
  const [decided, setDecided] = useState<Decided[]>([])

  const kinds = kindsIn(waiting)
  const shownKind = kinds.find(([k]) => k === kind)?.[0]
  const shown = shownKind ? waiting.filter((r) => r.kind === shownKind) : waiting
  const clean = cleanOf(waiting)
  const record = (row: ApprovalRow, outcome: Outcome, note?: string) =>
    setDecided((list) => [{ id: row.id, outcome, text: decidedText(row, note) }, ...list.filter((d) => d.id !== row.id)])

  const approveClean = () =>
    ask({
      intent: 'check',
      title: `Approve ${clean.length} requests?`,
      body: `${clean.map((r) => `${r.who} (${r.label})`).join(', ')}. None of these can be undone here.`,
      confirm: `Approve ${clean.length}`,
      cancel: 'Cancel',
      onConfirm: async () => {
        const faults: string[] = []
        for (const row of clean) {
          const e = await row.decide('approved')
          if (e) faults.push(e)
          else record(row, 'approved')
        }
        const done = clean.length - faults.length
        if (done) toast({ title: `${done} approved` })
        refuse(faults.length ? `${faults.length} ${faults.length === 1 ? 'was' : 'were'} not approved. ${faults[0]}` : null)
      },
    })

  return (
    <>
      <PageHead
        title="Approvals"
        sub={waitingText(waiting.length)}
        actions={
          clean.length >= 2 ? (
            <Btn busy={pending} onClick={approveClean}>
              Approve the {clean.length} with nothing to check
            </Btn>
          ) : undefined
        }
      />
      {kinds.length > 1 ? (
        <Seg
          label="Kind"
          style={{ marginBottom: 'var(--space-4)' }}
          options={[['all', 'All', waiting.length] as const, ...kinds.map(([k, n]) => [k, KIND_LABEL[k], n] as const)]}
          value={shownKind ?? 'all'}
          onChange={(k: ApprovalKind | 'all') => go({ to: '/approvals', search: k === 'all' ? {} : { kind: k }, replace: true })}
        />
      ) : null}
      <Fault text={fault} />
      <Fault text={refused} />
      {loading ? (
        <Loading className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <Card padded key={i}>
              <SkeletonLines lines={3} />
            </Card>
          ))}
        </Loading>
      ) : (
        <ApprovalList
          rows={shown}
          busy={pending}
          server={server}
          empty={
            <Empty good title="All caught up">
              {waiting.length ? 'No requests of this kind are waiting.' : 'Nothing is waiting for you. New requests show up here and on your Overview.'}
            </Empty>
          }
          onRefused={refuse}
          onDecided={(row, outcome, note) => {
            refuse(null)
            record(row, outcome, note)
          }}
        />
      )}
      {mine.length ? (
        <>
          <SectionHead>Your own requests</SectionHead>
          <div className="grid gap-3">
            {mine.map((row) => (
              <ApprovalCard
                key={row.id}
                who={row.who}
                kind={row.label}
                fact={row.fact}
                facts={row.facts}
                own={`You cannot decide your own request. ${row.decider ? `It is with ${row.decider}.` : 'Someone else decides it.'}`}
              />
            ))}
          </div>
        </>
      ) : null}
      {decided.length ? (
        <>
          <SectionHead>Decided just now</SectionHead>
          <div className="grid gap-3">
            {decided.map((d) => (
              <DecidedRow key={d.id} outcome={d.outcome}>
                {d.text}
              </DecidedRow>
            ))}
          </div>
        </>
      ) : null}
    </>
  )
}
