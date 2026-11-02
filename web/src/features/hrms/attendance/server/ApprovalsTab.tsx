import { Card } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Rows } from '@/shared/ui/DetailList'
import { Note } from '@/shared/ui/Layout'
import { SectionHead } from '@/shared/ui/PageHead'
import { useAttendanceBook } from '@/domain/attendance/attendanceBook'
import { useAttendanceWrites, useAttendanceWritesPending } from '@/domain/attendance/useAttendanceServer'
import { CORRECTION_KIND, DECISION_STATE, SWAP_STATE, minutesText } from '@/domain/attendance/attendance.map'
import { dayLabel, istClock, zoneLabel } from '@/shared/lib/ist'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { Btn } from '@/shared/ui/Button'
import { useUi } from '@/shared/ui/UiProvider'

export function ApprovalsTab() {
  const book = useAttendanceBook()
  const writes = useAttendanceWrites()
  const busy = useAttendanceWritesPending()
  const { toast } = useUi()
  const mineId = book.today?.day.staff_member_id
  const open = <T extends { decision: unknown }>(l: readonly T[]) => l.filter((x) => x.decision === null)
  const closed = <T extends { decision: unknown }>(l: readonly T[]) => l.filter((x) => x.decision !== null).slice(0, 8)
  const corrections = book.corrections
  const overtime = book.overtime
  const swaps = book.swaps

  return (
    <>
      <SectionHead>Corrections — {open(corrections).length} waiting</SectionHead>
      <Card>
        {corrections.length ? (
          <Rows bare>
            {[...open(corrections), ...closed(corrections)].map((r) => {
              const [label, kind] = DECISION_STATE(r.decision)
              return (
                <div className="rw" key={r.id}>
                  <span className="warn text-lead">◷</span>
                  <span>
                    <b>
                      {r.full_name} — {dayLabel(r.work_on)}
                    </b>
                    <div className="sd">
                      {CORRECTION_KIND[r.kind]}
                      {r.claimed_in_at ? ` · in ${istClock(r.claimed_in_at)} ${zoneLabel()}` : ''}
                      {r.claimed_out_at ? ` · out ${istClock(r.claimed_out_at)} ${zoneLabel()}` : ''}
                    </div>
                    <div className="sd gr">{r.reason}</div>
                    {r.decision_note ? <div className="sd gr">Note: {r.decision_note}</div> : null}
                  </span>
                  {r.decision === null ? (
                    <DecideButtons
                      can={r.can_decide}
                      why={whyNot(r.staff_member_id === mineId)}
                      busy={busy}
                      noun="correction"
                      onDecide={async (d, n) => (await writes.decideCorrection(r.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )}
                </div>
              )
            })}
          </Rows>
        ) : (
          <Note>No corrections have been asked for.</Note>
        )}
      </Card>

      <SectionHead>Overtime — {open(overtime).length} waiting</SectionHead>
      <Card>
        {overtime.length ? (
          <Rows bare>
            {[...open(overtime), ...closed(overtime)].map((o) => {
              const [label, kind] = DECISION_STATE(o.decision)
              return (
                <div className="rw" key={o.id}>
                  <span className="warn text-lead">◷</span>
                  <span>
                    <b>
                      {o.full_name} — {minutesText(o.minutes)} on {dayLabel(o.work_on)}
                    </b>
                    <div className="sd">{o.reason}</div>
                    <div className="sd gr">The system counted {minutesText(o.computed_minutes)} beyond the shift that day.</div>
                  </span>
                  {o.decision === null ? (
                    <DecideButtons
                      can={o.can_decide}
                      why={whyNot(o.staff_member_id === mineId)}
                      busy={busy}
                      noun="overtime"
                      onDecide={async (d, n) => (await writes.decideOvertime(o.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )}
                </div>
              )
            })}
          </Rows>
        ) : (
          <Note>No overtime has been claimed.</Note>
        )}
      </Card>

      <SectionHead>Shift swaps — {open(swaps).length} waiting</SectionHead>
      <Card>
        {swaps.length ? (
          <Rows bare>
            {[...open(swaps), ...closed(swaps)].map((s) => {
              const [label, kind] = SWAP_STATE(s)
              const iAmCover = s.cover_staff_member_id === mineId && s.cover_response === null && s.decision === null
              return (
                <div className="rw" key={s.id}>
                  <span className="warn text-lead">⇄</span>
                  <span>
                    <b>
                      {s.requester_name} wants {s.cover_name} to take {dayLabel(s.work_on)}
                    </b>
                    <div className="sd">{s.reason}</div>
                  </span>
                  {iAmCover ? (
                    <span className="flex gap-2">
                      <Btn size="sm" busy={busy} onClick={() => void writes.answerSwap(s.id, true).then((o) => toast(o.error ?? 'You agreed to cover'))}>
                        Agree
                      </Btn>
                      <Btn size="sm" variant="outline" busy={busy} onClick={() => void writes.answerSwap(s.id, false).then((o) => toast(o.error ?? 'You declined'))}>
                        Decline
                      </Btn>
                    </span>
                  ) : s.decision === null && s.cover_response === 'agreed' ? (
                    <DecideButtons
                      can={s.can_decide}
                      why={whyNot(s.requester_staff_member_id === mineId)}
                      busy={busy}
                      noun="swap"
                      onDecide={async (d, n) => (await writes.decideSwap(s.id, d, n)).error}
                    />
                  ) : (
                    <Chip kind={kind}>{label}</Chip>
                  )}
                </div>
              )
            })}
          </Rows>
        ) : (
          <Note>No swaps have been asked for.</Note>
        )}
      </Card>
      <Note top={10}>
        A request is decided by the lead of the person’s department, or an admin. Nobody decides their own.
        {book.caps.corrections || book.caps.overtime || book.caps.swaps ? '' : ' You hold no approval capability, so you see your own requests.'}
      </Note>
    </>
  )
}
