import { useEffect, useRef, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { kindLabel, rowLabel, type ApprovalKind, type ApprovalRow } from '@/domain/approvals/approvals'
import { useApprovals } from '@/domain/approvals/useApprovals'
import { useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { useSession } from '@/domain/auth/SessionProvider'
import { useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { useLoanWritesPending } from '@/domain/loans/useLoansServer'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useVariant } from '@/shared/lib/appearance'
import { Empty } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Card } from '@/shared/ui/Card'
import { Fault } from '@/shared/ui/Fault'
import { PageHead, SectionHead } from '@/shared/ui/PageHead'
import { ApprovalCard, DecidedRow } from '@/shared/ui/RequestCard'
import { Loading, SkeletonLines } from '@/shared/ui/Skeleton'
import { Seg } from '@/shared/ui/Seg'
import { useUi } from '@/shared/ui/UiProvider'
import { ApprovalList, type Outcome } from './ApprovalList'
import { cleanLabel, cleanOf, decidedText, kindsIn, waitingText } from './approvalsView'

interface Decided {
  id: string
  outcome: Outcome
  text: string
}

export default function ApprovalsPage() {
  const ui = useVariant()
  const reference = ui === 'reference'
  const { authority } = useSession()
  const server = authority === 'server'
  const { waiting, mine, loading, fault } = useApprovals()
  const pending = [useLeaveWritesPending(), useAttendanceWritesPending(), useLoanWritesPending()].some(Boolean)
  const { kind } = useSearch({ from: '/approvals' })
  const go = useGo()
  const { toast, ask } = useUi()
  const asking = useRef(false)
  const [refused, refuse] = useRefusal()
  const [decided, setDecided] = useState<Decided[]>([])

  const kinds = kindsIn(waiting)
  const shownKind = kinds.find(([k]) => k === kind)?.[0]
  const shown = shownKind ? waiting.filter((r) => r.kind === shownKind) : waiting
  const clean = cleanOf(shown)
  const live = useRef(waiting)
  const stale = !loading && !!kind && !shownKind
  useEffect(() => {
    live.current = waiting
  })
  useEffect(() => {
    if (stale) go({ to: '/approvals', search: {}, replace: true })
  }, [stale, go])
  const record = (row: ApprovalRow, outcome: Outcome, note?: string) =>
    setDecided((list) => [{ id: row.id, outcome, text: decidedText({ ...row, label: rowLabel(row, ui) }, note) }, ...list.filter((d) => d.id !== row.id)])

  const approveClean = () => {
    if (asking.current) return
    asking.current = true
    const ids = clean.map((r) => r.id)
    const onConfirm = async () => {
      const faults: string[] = []
      let done = 0
      for (const id of ids) {
        const row = live.current.find((r) => r.id === id)
        const e = row ? await row.decide('approved') : 'A request was decided or withdrawn while this was open.'
        if (e) faults.push(e)
        else if (row) {
          done += 1
          record(row, 'approved')
        }
      }
      if (done) toast({ title: `${done} approved` })
      refuse(faults.length ? `${faults.length} ${faults.length === 1 ? 'was' : 'were'} not approved. ${faults[0]}` : null)
    }
    ask(
      {
        intent: 'check',
        title: `${cleanLabel(clean, ui)}?`,
        body: `${clean.map((r) => `${r.who} (${rowLabel(r, ui)})`).join(', ')}. Each one is routine, with nothing that needs a look. None of these can be undone here.`,
        confirm: `Approve ${clean.length}`,
        cancel: 'Cancel',
        onConfirm,
      },
      () => {
        asking.current = false
      },
    )
  }

  return (
    <>
      <PageHead
        title="Approvals"
        sub={reference ? 'Review and respond to staff requests.' : waitingText(waiting.length)}
        actions={
          clean.length >= 2 ? (
            <Btn variant="outline" busy={pending} onClick={approveClean}>
              {reference ? `Review ${clean.length} eligible requests` : cleanLabel(clean, ui)}
            </Btn>
          ) : undefined
        }
      />
      {kinds.length > 1 ? (
        <div className="mb-4">
          <Seg
            label="Kind"
            options={[['all', 'All', waiting.length] as const, ...kinds.map(([k, n]) => [k, kindLabel(k, ui), n] as const)]}
            value={shownKind ?? 'all'}
            onChange={(k: ApprovalKind | 'all') => go({ to: '/approvals', search: k === 'all' ? {} : { kind: k }, replace: true })}
          />
        </div>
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
          <div className={reference ? 'tf-reqs' : 'grid gap-3'}>
            {mine.map((row) => (
              <ApprovalCard
                key={row.id}
                line={reference}
                who={row.who}
                kind={rowLabel(row, ui)}
                fact={row.fact}
                facts={row.facts}
                own={row.decider ? `With ${row.decider}` : 'With someone else to decide'}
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
