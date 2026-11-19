import { useSearch } from '@tanstack/react-router'
import { useGo } from '@/shared/hooks/useGo'
import { Banner } from '@/shared/ui/Banner'
import { Btn } from '@/shared/ui/Button'
import { Kpi, Kpis } from '@/shared/ui/Kpi'
import { Note } from '@/shared/ui/Layout'
import { PageHead } from '@/shared/ui/PageHead'
import { TabPanel, Tabs } from '@/shared/ui/Tabs'
import { Card, CardBody, CardHead } from '@/shared/ui/Card'
import { Chip } from '@/shared/ui/Chip'
import { List, ListItem } from '@/shared/ui/List'
import { useUi } from '@/shared/ui/UiProvider'
import { balanceDetail, daysText, unreadNames } from '@/domain/leave/leave.map'
import { useLeaveBook } from '@/domain/leave/leaveBook'
import { ApplyForm } from '@/shared/editors/requests/ApplyForm'
import { CompOffPanel } from './server/CompOffPanel'
import { useRulesLink } from '@/shared/hooks/useRulesLink'
import { RequestsPanel } from './server/RequestsPanel'
import { blockedBy } from '@/shared/lib/buttonProps'

type View = 'Requests' | 'Comp-offs' | 'Patterns'

function Patterns() {
  const book = useLeaveBook()
  if (book.unread.includes('patterns')) {
    return (
      <Banner tone="danger" title="Absence patterns could not be read from the server">
        Reload to try again.
      </Banner>
    )
  }
  return (
    <Card>
      <CardHead title="Absence worth a conversation, rather than absence in total" />
      {book.patterns.length ? (
        <List bare>
          {book.patterns.map((p) => (
            <ListItem
              key={p.staff_member_id}
              title={p.full_name}
              detail={`${p.total} absences · ${p.mondays} on a Monday · ${p.fridays} on a Friday · ${p.holiday_bridges} next to a holiday`}
              right={p.flagged ? <Chip kind="r">Worth a word</Chip> : <span className="tf-muted">—</span>}
            />
          ))}
        </List>
      ) : (
        <CardBody>
          <Note>No pattern stands out.</Note>
        </CardBody>
      )}
    </Card>
  )
}

export function ServerLeave() {
  const navigate = useGo()
  const book = useLeaveBook()
  const { openModal, closeModal, toast } = useUi()
  const { tab: tabParam, pill } = useSearch({ from: '/me/time' })
  const mineId = book.balances?.staff_member_id
  const waiting = book.requests.filter((r) => r.status === 'waiting')
  const onMe = waiting.filter((r) => r.can_decide)
  const showTeam = book.caps.view
  const rules = useRulesLink('leave', book.caps.manage)

  const apply = () =>
    openModal({
      title: 'Apply for leave',
      body: (
        <ApplyForm
          onDone={(spec) => {
            closeModal()
            toast(spec)
          }}
          onCancel={closeModal}
        />
      ),
    })

  const views: View[] = ['Requests', 'Comp-offs', ...(showTeam ? (['Patterns'] as View[]) : [])]
  const view: View = views.find((v) => v === tabParam) ?? 'Requests'
  const setView = (v: View) => navigate({ to: '/me/time', search: v === 'Requests' ? { part: 'leave', ...(pill ? { pill } : {}) } : { part: 'leave', tab: v }, replace: true })

  return (
    <>
      <PageHead
        band
        title="Leave"
        more={rules}
        sub={showTeam ? `${onMe.length} waiting on you · ${waiting.length} across the company` : 'Your requests and balances'}
        actions={
          <>
            {onMe.length ? (
              <Btn variant="outline" onClick={() => navigate({ to: '/approvals', search: { kind: 'leave' } })}>
                {onMe.length} to decide in Approvals
              </Btn>
            ) : null}
            <Btn variant="outline" onClick={() => navigate({ to: '/me/time', search: { part: 'calendar' } })}>
              Leave calendar
            </Btn>
            <Btn onClick={apply} {...blockedBy(book.noRecord && 'Your account has no staff record, so there is no leave book for it.', !book.types.length && 'No kind of leave is set up yet.')}>
              Apply for leave
            </Btn>
          </>
        }
        figures={
          view === 'Requests' && book.balances?.balances.length ? (
            <Kpis>
              {book.balances.balances.map((b) => (
                <Kpi key={b.leave_type_id} title={b.name} value={daysText(b.left)} valueTone={Number(b.left) > 0 ? undefined : 'warn'} detail={balanceDetail(b)} />
              ))}
            </Kpis>
          ) : undefined
        }
        tabs={<Tabs id="leave" tabs={views} value={view} onChange={setView} />}
      />
      {book.noRecord ? (
        <Banner tone="warning" title="Your account has no staff record">
          Balances and requests belong to a staff record. A company admin can link one under People, on the person’s page. You can still decide others’ requests.
        </Banner>
      ) : null}
      {book.unread.length ? (
        <Banner tone="danger" title="Part of leave could not be read from the server">
          Could not read: {unreadNames(book.unread)}. Reload to try again. Changes to those parts are off until they load.
        </Banner>
      ) : null}

      <TabPanel id="leave" index={views.indexOf(view)}>
        {view === 'Comp-offs' ? (
          <CompOffPanel />
        ) : view === 'Patterns' ? (
          <Patterns />
        ) : (
          <>
            {book.balances?.balances.length ? (
              <Note>Balances are worked out by the server from what was earned and the requests below, not a number anyone typed in.</Note>
            ) : book.noRecord ? null : (
              <Note top={10}>No kind of leave with a yearly quota is set up, so there are no balances yet.</Note>
            )}
            <RequestsPanel mineId={mineId} />
          </>
        )}
      </TabPanel>
    </>
  )
}
