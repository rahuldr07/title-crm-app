import { useState } from 'react'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { Seg } from '@/shared/ui/Tabs'
import { Card, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { Row, Rows } from '@/shared/ui/DetailList'
import { useUi } from '@/shared/ui/UiProvider'
import { balanceDetail, daysText } from '@/domain/leave/leave.map'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { ApplyForm } from './server/ApplyForm'
import { CompOffPanel } from './server/CompOffPanel'
import { PolicyPanel } from './server/PolicyPanel'
import { RequestsPanel } from './server/RequestsPanel'
import { blockedBy } from '@/shared/lib/buttonProps'

type View = 'Requests' | 'Comp-offs' | 'Patterns' | 'Policy'

function Patterns() {
  const book = useLeaveBook()
  if (book.unread.includes('patterns')) {
    return (
      <Banner kind="d" icon="⚑" title="Absence patterns could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  return (
    <Card>
      <CardHead title="Absence worth a conversation, rather than absence in total" />
      {book.patterns.length ? (
        <Rows bare>
          {book.patterns.map((p) => (
            <Row
              key={p.staff_member_id}
              title={p.full_name}
              detail={`${p.total} absences · ${p.mondays} on a Monday · ${p.fridays} on a Friday · ${p.holiday_bridges} next to a holiday`}
              right={p.flagged ? <Chip kind="r">Worth a word</Chip> : <span className="gr">—</span>}
            />
          ))}
        </Rows>
      ) : (
        <Note>No pattern stands out.</Note>
      )}
    </Card>
  )
}

export function ServerLeave() {
  const navigate = useGo()
  const book = useLeaveBook()
  const { openModal, closeModal, toast } = useUi()
  const [view, setView] = useState<View>('Requests')
  const mineId = book.balances?.staff_member_id
  const waiting = book.requests.filter((r) => r.status === 'waiting')
  const onMe = waiting.filter((r) => r.can_decide)
  const showTeam = book.caps.view

  const apply = () =>
    openModal({
      title: 'Apply for leave',
      body: (
        <ApplyForm
          onDone={(m) => {
            closeModal()
            toast(m)
          }}
          onCancel={closeModal}
        />
      ),
    })

  const views: [View, string][] = [
    ['Requests', 'Requests'],
    ['Comp-offs', 'Comp-offs'],
    ...(showTeam ? ([['Patterns', 'Patterns']] as [View, string][]) : []),
    ['Policy', 'Policy'],
  ]

  return (
    <>
      <PageHead
        title="Leave"
        sub={showTeam ? `${onMe.length} waiting on you · ${waiting.length} across the company` : 'Your requests and balances'}
        actions={
          <>
            <Seg label="Leave view" options={views} value={view} onChange={setView} />
            <Btn variant="outline" onClick={() => navigate({ to: '/leave/calendar' })}>
              Leave calendar
            </Btn>
            <Btn onClick={apply} {...blockedBy(book.noRecord && 'Your account has no staff record, so there is no leave book for it.', !book.types.length && 'No kind of leave is set up yet.')}>
              Apply for leave
            </Btn>
          </>
        }
      />
      {book.noRecord ? (
        <Banner kind="r" icon="◷" title="Your account has no staff record">
          Balances and requests belong to a staff record. A company admin can link one under Company, Staff. You can still read the policy and decide others’ requests.
        </Banner>
      ) : null}
      {book.unread.length ? (
        <Banner kind="d" icon="⚑" title="Part of leave could not be read from the server">
          {book.unread.join(', ')}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}

      {view === 'Policy' ? (
        <PolicyPanel />
      ) : view === 'Comp-offs' ? (
        <CompOffPanel mineId={mineId} />
      ) : view === 'Patterns' ? (
        <Patterns />
      ) : (
        <>
          {book.balances?.balances.length ? (
            <>
              <Kpis>
                {book.balances.balances.map((b) => (
                  <Kpi key={b.leave_type_id} title={b.name} value={<span className={Number(b.left) > 0 ? '' : 'warn'}>{daysText(b.left)}</span>} detail={balanceDetail(b)} />
                ))}
              </Kpis>
              <Note top={10}>Balances are worked out by the server from what was earned and the requests below, not a number anyone typed in.</Note>
            </>
          ) : book.noRecord ? null : (
            <Note top={10}>No kind of leave with a yearly quota is set up, so there are no balances yet.</Note>
          )}
          <RequestsPanel mineId={mineId} />
        </>
      )}
    </>
  )
}
