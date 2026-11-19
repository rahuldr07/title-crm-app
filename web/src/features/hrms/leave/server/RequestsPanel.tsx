import { Refusal } from '@/shared/lib/refusal'
import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Fault } from '@/shared/ui/Fault'
import { useRefusal } from '@/shared/hooks/useRefusal'
import { Pill, Btn } from '@/shared/ui/Button'
import { Chip } from '@/shared/ui/Chip'
import { DataTable, type DataRow } from '@/shared/ui/DataTable'
import { Banner } from '@/shared/ui/Banner'
import { useUi } from '@/shared/ui/UiProvider'
import { useConfirm } from '@/shared/ui/Confirm'
import { DecideButtons, whyNot } from '@/shared/ui/DecideButtons'
import { istDay } from '@/shared/lib/ist'
import { wallNow } from '@/shared/lib/clock'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { useLeaveWrites, useLeaveWritesPending } from '@/domain/leave/useLeaveServer'
import { countBy, daysText, mayCancel, matches, spanText, STATUS, type RequestFilterKey } from '@/domain/leave/leave.map'
import type { WireRequest } from '@/domain/leave/leave.api'
import { FilterBar } from '@/shared/ui/FilterBar'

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
  const { toast } = useUi()
  const ask = useConfirm()
  const navigate = useGo()
  const { pill, tab } = useSearch({ from: '/me/time' })
  const filter: RequestFilterKey = FILTERS.some(([k]) => k === pill) ? (pill as RequestFilterKey) : 'waiting'
  const setFilter = (k: RequestFilterKey) => navigate({ to: '/me/time', search: { part: 'leave', ...(tab ? { tab } : {}), ...(k === 'waiting' ? {} : { pill: k }) }, replace: true })
  const [fault, refuse] = useRefusal()
  const list = book.requests
  const shown = list.filter((r) => matches(filter, r))
  const today = istDay(wallNow())

  const cancel = (r: WireRequest) => {
    const { started } = mayCancel(r, today)
    ask({
      intent: 'loss',
      title: started ? 'That leave has already started' : 'Cancel this request?',
      body: `${daysText(r.days)} day${Number(r.days) === 1 ? '' : 's'} of ${r.type_name}, ${spanText(r)}. ${started ? 'The server decides whether a leave that has begun can still be cancelled, and says why if not.' : 'Any balance held for it goes straight back.'}`,
      confirm: 'Cancel the request',
      cancel: 'Keep it',
      onConfirm: async () => {
        const o = await writes.cancel(r.id)
        if (o.error) throw new Refusal(o.error)
        toast({ title: 'Request canceled', rec: r.full_name, text: 'Any balance held for it is back.' })
      },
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
              {r.cover_reason ? <div className="tf-cell-sub">Cover: {r.cover_reason}</div> : null}
              {r.decision_note ? <div className="tf-cell-sub">Note: {r.decision_note}</div> : null}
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
                  rec={r.full_name}
                  onSettled={refuse}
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
        <Banner tone="danger" title="Requests could not be read from the server">
          Reload to try again.
        </Banner>
      ) : null}
      <Fault text={fault} />
      <FilterBar className="mt-4" facets={<>
        {FILTERS.map(([key, label]) => (
          <Pill key={key} on={filter === key} count={key === 'all' ? list.length : countBy(list, key === 'waiting' ? 'waiting' : key)} onClick={() => setFilter(key)}>
            {label}
          </Pill>
        ))}
      </>} />
      <DataTable
        noun="requests"
        min={900}
        mobile="cards"
        cols={[{ l: 'Who', w: 160, f: 0, card: 'primary' }, { l: 'Type', w: 130, f: 0 }, { l: 'Dates', w: 190, f: 0 }, { l: 'Days', w: 90, f: 0 }, { l: 'Reason' }, { l: 'Decision', w: 230, f: 0, pin: 'end' }]}
        rows={rows}
        emptyText={filter === 'all' ? 'No leave has been asked for yet. Apply for leave starts a request, and it appears here.' : 'Nothing in this state right now. Choose All to see every request.'}
      />
    </>
  )
}
