import type { ReactNode } from 'react'
import { Refusal } from '@/shared/lib/refusal'
import { useStageName } from '@/domain/company/naming'
import { useSession } from '@/domain/auth/SessionProvider'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { useGo } from '@/shared/hooks/useGo'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useStaffEditor } from '@/shared/editors/useStaffEditor'
import { Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { Fault } from '@/shared/ui/Fault'
import { KeyValues } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { fmtDate } from '@/shared/lib/format'
import type { Candidate, CandidateOut } from '@/data/types'
import { closeCandidate, joinCandidate, joinDraft, joinRefusal, moveBack, moveCandidate, nextStage, prevStage, reopenCandidate, useBoard } from './hiring'

const OUT_WORDS: Record<CandidateOut['k'], { verb: string; title: string; label: string; example: string; toast: string }> = {
  rejected: { verb: 'Reject', title: 'Reject', label: 'Why they are rejected', example: 'For example: no right to work', toast: 'Candidate rejected' },
  withdrew: { verb: 'Mark withdrawn', title: 'Mark withdrawn', label: 'Why they withdrew', example: 'For example: took another offer', toast: 'Marked withdrawn' },
}

export const outcomeOf = (c: Candidate): string =>
  c.staff ? 'Joined' : c.out?.k === 'rejected' ? 'Rejected' : c.out ? 'Withdrew' : c.stage

export function CandidatePanel({ id, times }: { id: string; times: number }) {
  const { me } = useSession()
  const stageName = useStageName()
  const { closeModal, toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const { editStaff } = useStaffEditor()
  const { candidates, openings } = useBoard()
  const [fault, refuse] = useRefusal()
  const c = candidates.find((x) => x.id === id)
  if (!c) return <Note size="body" margin={0}>That candidate is no longer on the board.</Note>
  const job = openings.find((o) => o.id === c.job)
  const next = nextStage(c.stage)
  const prev = prevStage(c.stage)
  const live = !c.staff && !c.out

  const step = (write: () => string | null, text: string) => {
    if (refuse(write())) toast({ title: 'Moved', rec: c.n, text })
  }
  const join = () => editStaff(undefined, joinDraft(c, openings), (person) => joinCandidate(me, c.id, person))
  const takeOff = (k: CandidateOut['k']) => {
    const w = OUT_WORDS[k]
    ask({
      intent: 'loss',
      title: `${w.title}: ${c.n}?`,
      body: 'They leave the board. The reason stays on their record, and Reopen brings them back at the stage they left.',
      reason: { label: w.label, placeholder: w.example },
      confirm: w.verb,
      cancel: 'Keep them',
      onConfirm: (why) => {
        const refused = closeCandidate(me, c.id, k, why ?? '')
        if (refused) throw new Refusal(refused)
        refuse(null)
        toast({ title: w.toast, rec: c.n })
      },
    })
  }

  return (
    <div className="grid gap-4">
      <Fault text={fault} />
      <KeyValues
        rows={([
          ['Role', job ? `${job.title} · ${stageName(job.dep)}` : 'Opening closed'],
          ['Stage', <Chip key="s" kind={c.staff ? 'v' : c.out ? 'd' : 'b'}>{outcomeOf(c)}</Chip>],
          ['Experience', `${c.exp} year${c.exp === 1 ? '' : 's'}`],
          ['Source', c.src],
          ['Applied', fmtDate(c.at)],
          c.note ? ['Note', c.note] : null,
          times > 1 ? ['Check', <span key="d" className="text-warning-strong">{times} candidates under this name. Check it is not the same person twice.</span>] : null,
          c.out ? [c.out.k === 'rejected' ? 'Rejected' : 'Withdrew', `${c.out.why} · ${c.out.by}, ${fmtDate(c.out.at)} · left at ${c.stage}`] : null,
        ] satisfies ([ReactNode, ReactNode] | null)[]).filter((r) => r !== null)}
      />
      <div className="flex flex-wrap gap-2">
        {c.staff ? (
          <Btn onClick={() => { closeModal(); navigate({ to: '/staff/$personId', params: { personId: c.staff ?? '' } }) }}>Open staff record</Btn>
        ) : c.out ? (
          <Btn onClick={() => { if (refuse(reopenCandidate(me, c.id))) toast({ title: 'Reopened', rec: c.n, text: `Back at ${c.stage}.` }) }}>Reopen at {c.stage}</Btn>
        ) : next === 'Joined' ? (
          <Btn onClick={join} disabled={!!joinRefusal(c.id)} why={joinRefusal(c.id) ?? ''}>Mark joined</Btn>
        ) : next ? (
          <Btn onClick={() => step(() => moveCandidate(me, c.id), `To ${next}.`)}>Move to {next}</Btn>
        ) : null}
        {live && prev ? (
          <Btn variant="outline" onClick={() => step(() => moveBack(me, c.id), `Back to ${prev}.`)}>
            Back to {prev}
          </Btn>
        ) : null}
        {live ? (
          <>
            <Btn variant="outline" onClick={() => takeOff('withdrew')}>Withdrew</Btn>
            <Btn variant="destructive" onClick={() => takeOff('rejected')}>Reject</Btn>
          </>
        ) : null}
      </div>
    </div>
  )
}
