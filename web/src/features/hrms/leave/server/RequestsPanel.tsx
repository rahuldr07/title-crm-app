import { useState } from 'react'
import { Pill, Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Note } from '@/shared/ui/Layout'
import { Banner } from '@/shared/ui/Banner'
import { useUi } from '@/shared/ui/UiProvider'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { countBy, daysText, mayCancel, matches, spanText, STATUS, type RequestFilterKey } from '@/domain/leave/leave.map'
import type { WireRequest } from '@/domain/leave/leave.api'

const FILTERS: [RequestFilterKey, string][] = [
  ['waiting', 'Waiting'],
  ['approved', 'Approved'],
  ['declined', 'Declined'],
  ['all', 'All'],
]

export function RequestsPanel({ mineId }: { mineId: string | undefined }) {
  const book = useLeaveBook()
  const writes = useLeaveWrites()
  const busy = useLeaveWritesPending()
  const { openModal, closeModal, toast } = useUi()
  const [filter, setFilter] = useState<RequestFilterKey>('waiting')
  const list = book.requests
  const shown = list.filter((r) => matches(filter, r))
  const today = istDay(wallNow())

  const cancel = (r: WireRequest) => {
    const { started } = mayCancel(r, today)
    openModal({
      title: started ? 'That leave has already started' : 'Cancel this request?',
      body: (
        <>
          <Note plain size="body">
            {daysText(r.days)} day{Number(r.days) === 1 ? '' : 's'} of {r.type_name}, {spanText(r)}.
          </Note>
          <Note>{started ? 'The server decides whether a leave that has begun can still be cancelled, and says why if not.' : 'Any balance held for it goes straight back.'}</Note>
        </>
      ),
      footer: (
        <>
          <Btn variant="outline" onClick={closeModal}>
            Keep it
          </Btn>
          <Btn
            busy={busy}
            onClick={() =>
              void writes.cancel(r.id).then((o) => {
                closeModal()
                toast(o.error ?? 'Cancelled, balance restored')
              })
            }
          >
            Cancel the request
          </Btn>
        </>
      ),
    })
  }

  const rows: DataRow[] = shown.map((r) => {
    const [label, kind] = STATUS[r.status]
    return {
      id: r.id,
      c: [
        { v: r.full_name, s: r.staff_member_id === mineId ? 'you' : undefined },
        { v: r.type_name },
        { v: spanText(r), mono: true, s: r.short_notice ? 'short notice' : undefined },
        { v: daysText(r.days), mono: true, s: r.unpaid_days && Number(r.unpaid_days) ? `${daysText(r.unpaid_days)} unpaid` : undefined },
        {
          raw: (
            <div>
              {r.reason}
              {r.cover_reason ? <div className="sd gr">Cover: {r.cover_reason}</div> : null}
              {r.decision_note ? <div className="sd gr">Note: {r.decision_note}</div> : null}
            </div>
          ),
        },
        {
          raw:
            r.status === 'waiting' ? (
              <span className="flex flex-wrap items-center gap-2">
                <DecideButtons
                  can={r.can_decide}
                  why={whyNot(r.staff_member_id === mineId)}
                  busy={busy}
                  noun="request"
                  onDecide={async (d, n) => (await writes.decide(r.id, d === 'refused' ? 'declined' : 'approved', n)).error}
                />
                {r.can_cancel ? (
                  <Btn size="sm" variant="outline" onClick={() => cancel(r)}>
                    Cancel
                  </Btn>
                ) : null}
              </span>
            ) : (
              <span className="flex flex-wrap items-center gap-2">
                <Chip kind={kind}>{label}</Chip>
                {r.can_cancel ? (
                  <Btn size="sm" variant="outline" onClick={() => cancel(r)}>
                    Cancel
                  </Btn>
                ) : null}
              </span>
            ),
        },
      ],
    }
  })

  return (
    <>
      {book.unread.includes('requests') ? (
        <Banner kind="d" icon="⚑" title="Requests could not be read from the server">
          Reload to try again.
        </Banner>
      ) : null}
      <div className="fbar mt-4">
        {FILTERS.map(([key, label]) => (
          <Pill key={key} on={filter === key} count={key === 'all' ? list.length : countBy(list, key === 'waiting' ? 'waiting' : key)} onClick={() => setFilter(key)}>
            {label}
          </Pill>
        ))}
      </div>
      <DataTable
        noun="requests"
        min={900}
        cols={[{ l: 'Who', w: 160, f: 0 }, { l: 'Type', w: 130, f: 0 }, { l: 'Dates', w: 190, f: 0 }, { l: 'Days', w: 90, f: 0 }, { l: 'Reason' }, { l: 'Decision', w: 230, f: 0 }]}
        rows={rows}
        emptyText={filter === 'all' ? 'No leave has been asked for yet. Apply for leave starts a request, and it appears here.' : 'Nothing in this state right now. Choose All to see every request.'}
      />
    </>
  )
}
