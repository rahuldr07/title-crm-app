import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { CORRECTION_KIND, DECISION_STATE, SWAP_STATE, minutesText, swapsToAnswer } from '@/domain/attendance/attendance.map'
import { dayLabel, istClock, zoneLabel } from '@/shared/lib/ist'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { Btn } from '@/shared/ui/Button'
import { useUi } from '@/shared/ui/UiProvider'

const open = <T extends { decision: unknown }>(l: readonly T[]) => l.filter((x) => x.decision === null)
const closed = <T extends { decision: unknown }>(l: readonly T[]) => l.filter((x) => x.decision !== null).slice(0, 8)

export function ApprovalsTab() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast } = useUi()
  const [fault, refuse] = useRefusal()
  const mineId = book.today?.day.staff_member_id
  const { corrections, overtime, swaps } = book
  const toAnswer = new Set(swapsToAnswer(swaps, mineId).map((s) => s.id))
  const answer = (id: string, agree: boolean, rec: string) =>
    void writes.answerSwap(id, agree).then((o) => {
      if (refuse(o.error)) toast({ title: agree ? 'You agreed to cover' : 'You declined to cover', rec })
    })

  return (
    <>
      <Fault text={fault} />
      <SectionHead>Corrections — {open(corrections).length} waiting</SectionHead>
      {corrections.length ? (
        <List>
          {[...open(corrections), ...closed(corrections)].map((r) => {
            const [label, kind] = DECISION_STATE(r.decision)
            return (
              <ListItem
                wrap
                key={r.id}
                icon={<span className="text-warning-text text-base">◷</span>}
                title={`${r.full_name} — ${dayLabel(r.work_on)}`}
                detail={
                  <>
                    <span className="block">
                      {CORRECTION_KIND[r.kind]}
                      {r.claimed_in_at ? ` · in ${istClock(r.claimed_in_at)} ${zoneLabel()}` : ''}
                      {r.claimed_out_at ? ` · out ${istClock(r.claimed_out_at)} ${zoneLabel()}` : ''}
                    </span>
                    <span className="block">{r.reason}</span>
                    {r.decision_note ? <span className="block">Note: {r.decision_note}</span> : null}
                  </>
                }
                right={
                  r.decision === null ? (
                    <DecideButtons
                      can={r.can_decide}
                      why={whyNot(r.staff_member_id === mineId)}
                      busy={busy}
                      noun="correction"
                      rec={r.full_name}
                      onSettled={refuse}
                      onDecide={async (d, n) => (await writes.decideCorrection(r.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )
                }
              />
            )
          })}
        </List>
      ) : (
        <Note>No corrections have been asked for.</Note>
      )}

      <SectionHead>Overtime — {open(overtime).length} waiting</SectionHead>
      {overtime.length ? (
        <List>
          {[...open(overtime), ...closed(overtime)].map((o) => {
            const [label, kind] = DECISION_STATE(o.decision)
            return (
              <ListItem
                wrap
                key={o.id}
                icon={<span className="text-warning-text text-base">◷</span>}
                title={`${o.full_name} — ${minutesText(o.minutes)} on ${dayLabel(o.work_on)}`}
                detail={
                  <>
                    <span className="block">{o.reason}</span>
                    <span className="block">The system counted {minutesText(o.computed_minutes)} beyond the shift that day.</span>
                  </>
                }
                right={
                  o.decision === null ? (
                    <DecideButtons
                      can={o.can_decide}
                      why={whyNot(o.staff_member_id === mineId)}
                      busy={busy}
                      noun="overtime"
                      rec={o.full_name}
                      onSettled={refuse}
                      onDecide={async (d, n) => (await writes.decideOvertime(o.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )
                }
              />
            )
          })}
        </List>
      ) : (
        <Note>No overtime has been claimed.</Note>
      )}

      <SectionHead>Shift swaps — {open(swaps).length} waiting</SectionHead>
      {swaps.length ? (
        <List>
          {[...open(swaps), ...closed(swaps)].map((s) => {
            const [label, kind] = SWAP_STATE(s)
            const iAmCover = toAnswer.has(s.id)
            return (
              <ListItem
                wrap
                key={s.id}
                icon={<span className="text-warning-text text-base">⇄</span>}
                title={`${s.requester_name} wants ${s.cover_name} to take ${dayLabel(s.work_on)}`}
                detail={s.reason}
                right={
                  iAmCover ? (
                    <span className="flex gap-2">
                      <Btn size="sm" busy={busy} onClick={() => answer(s.id, true, s.requester_name)}>
                        Agree
                      </Btn>
                      <Btn size="sm" variant="outline" busy={busy} onClick={() => answer(s.id, false, s.requester_name)}>
                        Decline
                      </Btn>
                    </span>
                  ) : s.decision === null && s.cover_response === 'agreed' ? (
                    <DecideButtons
                      can={s.can_decide}
                      why={whyNot(s.requester_staff_member_id === mineId)}
                      busy={busy}
                      noun="swap"
                      rec={s.requester_name}
                      onSettled={refuse}
                      onDecide={async (d, n) => (await writes.decideSwap(s.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )
                }
              />
            )
          })}
        </List>
      ) : (
        <Note>No swaps have been asked for.</Note>
      )}
      <Note top={10}>
        A request is decided by the lead of the person’s department, or an admin. Nobody decides their own.
        {book.caps.corrections || book.caps.overtime || book.caps.swaps ? '' : ' You cannot approve requests, so you see your own.'}
      </Note>
    </>
  )
}
