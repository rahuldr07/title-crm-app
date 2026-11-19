import type { ReactNode } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useGo } from '@/shared/hooks/useGo'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { KeyValues } from '@/shared/ui/DetailList'
import { Peek } from '@/shared/ui/Peek'
import { RowActions } from '@/shared/ui/RowActions'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { hiringRefusal, useHiringBook } from '@/domain/recruitment/hiringBook'
import { useHiringWrites, useHiringWritesPending } from '@/domain/recruitment/useHiringServer'
import { actionFor, nextStage, STAGE_LABEL, years } from '@/domain/recruitment/hiring.map'
import type { WireCandidate } from '@/domain/recruitment/hiring.api'
import { fmtDate } from '@/shared/lib/format'
import { blockedBy } from '@/shared/lib/buttonProps'
import type { ToastSpec } from '@/shared/lib/toastSpec'
import { JoinModal } from './ServerHiringForms'
import { PeekActions } from '@/features/hrms/recruitment/PeekActions'

const outcome = (c: WireCandidate): string => (c.staff_member_id ? 'Joined' : STAGE_LABEL[c.stage])

export const outcomeKind = (c: WireCandidate) => (c.staff_member_id ? 'v' : c.stage === 'rejected' ? 'd' : 'b')

export function ServerCandidatePeek({ c, onClose }: { c: WireCandidate; onClose: () => void }) {
  const book = useHiringBook()
  const writes = useHiringWrites()
  const busy = useHiringWritesPending()
  const navigate = useGo()
  const { openModal, closeModal, toast } = useUi()
  const ask = useConfirm()
  const [fault, refuse] = useRefusal()
  const manage = hiringRefusal(book, 'Changing hiring', 'manage', 'candidates')
  const joinWhy = hiringRefusal(book, 'Marking someone joined', 'people')
  const run = (work: Promise<{ error: string | null }>, ok: ToastSpec) =>
    void work.then((o) => {
      if (refuse(o.error)) toast(ok)
    })
  const next = nextStage(c.stage)
  const action = actionFor(c)

  const join = () =>
    openModal({
      title: `Mark ${c.full_name} joined`,
      body: (
        <JoinModal
          c={c}
          onDone={(m, staffId) => {
            closeModal()
            toast(m)
            if (staffId) navigate({ to: '/people/$personId', params: { personId: staffId } })
          }}
        />
      ),
    })

  const reject = () =>
    ask({
      intent: 'loss',
      title: `Reject ${c.full_name}?`,
      body: 'The candidate leaves the board. The reason is kept on their record.',
      reason: { label: 'Why they are rejected', placeholder: 'For example: no right to work' },
      confirm: 'Reject the candidate',
      cancel: 'Keep them',
      onConfirm: async (why) => {
        const out = await writes.reject(c.id, why ?? '')
        if (out.error) throw new Refusal(out.error)
        refuse(null)
        toast({ title: 'Candidate rejected', rec: c.full_name })
      },
    })

  const primary =
    action === 'open' ? (
      <Btn onClick={() => navigate({ to: '/people/$personId', params: { personId: c.staff_member_id ?? '' } })}>Open staff record</Btn>
    ) : action === 'join' ? (
      <Btn {...blockedBy(joinWhy)} busy={busy} onClick={join}>
        Mark joined
      </Btn>
    ) : action === 'advance' && next ? (
      <Btn {...blockedBy(manage)} busy={busy} onClick={() => run(writes.advance(c.id), { title: 'Moved on', rec: c.full_name, text: `To ${STAGE_LABEL[next]}.` })}>
        Move to {STAGE_LABEL[next]}
      </Btn>
    ) : action === 'reopen' ? (
      <Btn {...blockedBy(manage)} busy={busy} onClick={() => run(writes.reopen(c.id), { title: 'Reopened', rec: c.full_name })}>
        Reopen
      </Btn>
    ) : null
  const live = !c.staff_member_id && c.stage !== 'rejected' && c.stage !== 'joined'

  return (
    <Peek
      open
      onOpenChange={(open) => !open && onClose()}
      title={c.full_name}
      eyebrow={c.opening_title}
      actions={
        <PeekActions>
          {live ? <RowActions name={c.full_name} actions={[{ label: 'Reject', danger: true, refused: manage, onSelect: reject }]} /> : null}
          {primary}
        </PeekActions>
      }
    >
      <Fault text={fault} />
      <KeyValues
        rows={([
          ['Stage', <Chip key="s" kind={outcomeKind(c)}>{outcome(c)}</Chip>],
          ['Experience', `${years(c.experience_years)} years`],
          c.source ? ['Source', c.source] : null,
          ['Applied', fmtDate(new Date(c.applied_at))],
          c.joined_at ? ['Joined', fmtDate(new Date(c.joined_at))] : null,
          c.note ? ['Note', c.note] : null,
          c.rejected_reason ? ['Rejected', c.rejected_reason] : null,
        ] satisfies ([ReactNode, ReactNode] | null)[]).filter((r) => r !== null)}
      />
    </Peek>
  )
}
