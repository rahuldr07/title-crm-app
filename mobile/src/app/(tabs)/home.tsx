import { router } from 'expo-router'
import { View } from 'react-native'
import { canApprove, roleKind, seesSignIns } from '@/auth/access'
import { useSession } from '@/auth/session'
import { lastDays, useApprovals, useDashboard, useDays, useOrders, useSignIns } from '@/data/hooks'
import type { Order } from '@/data/types'
import { radius, space, statusLabel, toneOfStatus, useTheme } from '@/theme'
import { clock, day, due, greeting } from '@/ui/format'
import { Avatar, Banner, Button, Card, EmptyState, Failed, Kpi, Loading, Meter, Note, Screen, SectionHeader, Stat, Text } from '@/ui/kit'
import { countPresence, PersonRow, useRoster } from '@/ui/people'
import { useNow } from '@/ui/now'
import { OrderRow, StageBar } from '@/ui/orders'

export default function Home() {
  const { has } = useSession()
  const kind = roleKind(has)
  if (kind === 'hr') return <HrToday />
  return kind === 'staff' ? <MyWork /> : <Overview admin={kind === 'admin'} />
}

const DAILY_TARGET = 12

function MyWork() {
  const { me } = useSession()
  const mine = useOrders({ view: 'mine_now' })
  const done = useOrders({ view: 'finished' })
  const rows = mine.data?.rows ?? []
  const now = rows.find((o) => o.holder_state === 'working') ?? null
  const waiting = rows.filter((o) => o.status === 'on_hold')
  const next = rows.filter((o) => o !== now && o.status !== 'on_hold')
  const finished = done.data?.total ?? 0
  return (
    <Screen
      title={`${greeting()}, ${me?.name.split(' ')[0] ?? ''}`}
      subtitle={new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}
      refreshing={mine.isRefetching}
      onRefresh={() => void mine.refetch()}
    >
      {mine.isPending ? (
        <Loading />
      ) : mine.error ? (
        <Failed error={mine.error} onRetry={() => void mine.refetch()} />
      ) : (
        <>
          <NowCard order={now} queued={next.length} />
          <SectionHeader label="Today" />
          <View style={{ flexDirection: 'row' }}>
            <Kpi wide label="Finished today" value={`${finished} / ${DAILY_TARGET}`} detail={finished >= DAILY_TARGET ? 'Target reached' : `${DAILY_TARGET - finished} to reach target`} tone={finished >= DAILY_TARGET ? 'success' : 'warning'}>
              <Meter value={finished} max={DAILY_TARGET} />
            </Kpi>
          </View>
          <SectionHeader label="Next up" count={next.length} action={next.length > 5 ? 'See all' : undefined} onAction={() => router.push('/orders')} />
          {next.length ? (
            <Card flush>
              {next.slice(0, 5).map((o, i, a) => (
                <OrderRow key={o.id} order={o} last={i === a.length - 1} />
              ))}
            </Card>
          ) : (
            <Card>
              <Text v="subhead" tone="muted">
                Nothing else is queued for you.
              </Text>
            </Card>
          )}
          {waiting.length ? (
            <>
              <SectionHeader label="Waiting" count={waiting.length} />
              <Card flush>
                {waiting.slice(0, 3).map((o, i, a) => (
                  <OrderRow key={o.id} order={o} last={i === a.length - 1} sub={o.waiting?.reason ? `Waiting on ${o.waiting.waiting_on ?? 'someone'}: ${o.waiting.reason}` : 'On hold'} />
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  )
}

function NowCard({ order, queued }: { order: Order | null; queued: number }) {
  const now = useNow()
  const { c } = useTheme()
  if (!order)
    return (
      <Card tinted>
        <EmptyState icon="cafe-outline" title="Nothing in hand" text={queued ? 'Pick the next order from your queue.' : 'New work appears here when a lead assigns it.'} />
      </Card>
    )
  const d = due(order)
  const step = order.stages.find((s) => s.status === 'in_progress')
  const mins = step?.working_since ? Math.round((now - Date.parse(step.working_since)) / 60000) : 0
  return (
    <Card tinted style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text v="footnote" style={{ fontWeight: '600', flex: 1, color: c.primarySoftText }}>
          Working now · {mins}m
        </Text>
        <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: '600' }}>
          {d.text}
        </Text>
      </View>
      <View>
        <Text v="title" numberOfLines={2}>
          {order.client_file_number}
        </Text>
        <Text v="subhead" tone="secondary">
          {order.property_street}, {order.property_city} · {order.county_id}, {order.property_state}
        </Text>
      </View>
      <StageBar order={order} />
      {order.sent_back ? <Note title="Returned by QC" text="Open the order to see what to fix." /> : null}
      <Button label={`Continue ${statusLabel(order.status).toLowerCase()}`} onPress={() => router.push(`/orders/${order.id}`)} />
    </Card>
  )
}

function Overview({ admin }: { admin: boolean }) {
  const { me, has } = useSession()
  const approvals = useApprovals(canApprove(has))
  const { c } = useTheme()
  const q = useDashboard()
  const d = q.data
  const max = Math.max(1, ...(d?.open_by_status.map((s) => s.count) ?? [1]))
  return (
    <Screen title="Overview" subtitle={`${greeting()}, ${me?.name.split(' ')[0] ?? ''}`} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      {q.isPending ? (
        <Loading />
      ) : !d ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <View style={{ gap: space[2] }}>
            {d.past_due ? <Banner tone="danger" icon="alert-circle-outline" text={`${d.past_due} ${d.past_due === 1 ? 'order is' : 'orders are'} late`} onPress={() => router.push({ pathname: '/orders', params: { view: 'late' } })} /> : null}
            {d.unassigned ? <Banner tone="warning" icon="person-add-outline" text={`${d.unassigned} ${d.unassigned === 1 ? 'order has' : 'orders have'} nobody on them`} onPress={() => router.push({ pathname: '/orders', params: { view: 'nobody' } })} /> : null}
            {approvals.items.length ? <Banner tone="info" icon="checkmark-done-circle-outline" text={`${approvals.items.length} ${approvals.items.length === 1 ? 'request is' : 'requests are'} waiting for your approval`} onPress={() => router.push('/approvals')} /> : null}
          </View>
          <TeamToday />
          <SectionHeader label="Orders today" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
            <Kpi wide label="Open orders" value={String(d.open_orders)} detail={`${d.due_within_4h} due in the next 4 hours`} onPress={() => router.push('/orders')} />
            <Kpi label="Received today" value={String(d.throughput.received_today)} detail={`${d.throughput.received_week} this week`} />
            <Kpi label="Sent today" value={String(d.throughput.delivered_today)} detail={`${d.throughput.delivered_week} this week`} />
            <Kpi label="Late" value={String(d.past_due)} tone={d.past_due ? 'danger' : undefined} onPress={() => router.push({ pathname: '/orders', params: { view: 'late' } })} />
            <Kpi
              label="On time this week"
              value={d.on_time.rate_bps === null ? '—' : `${(d.on_time.rate_bps / 100).toFixed(1)}%`}
              detail={`Target ${(d.on_time.target_bps / 100).toFixed(0)}%`}
              tone={d.on_time.meets_target === false ? 'danger' : d.on_time.meets_target ? 'success' : undefined}
            />
          </View>
          <SectionHeader label="By stage" />
          <Card flush>
            {d.open_by_status.map((s, i, a) => {
              const tone = c.stage[toneOfStatus(s.status)]
              return (
                <View key={s.status} style={{ paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: i === a.length - 1 ? 0 : 1, borderBottomColor: c.border, gap: space[2] }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone.solid }} />
                    <Text v="callout" style={{ flex: 1 }}>
                      {statusLabel(s.status)}
                    </Text>
                    <Text v="headline" style={{ fontVariant: ['tabular-nums'] }}>
                      {s.count}
                    </Text>
                  </View>
                  <View style={{ height: 4, borderRadius: radius.dot, backgroundColor: c.meter.track }}>
                    <View style={{ height: 4, borderRadius: radius.dot, width: `${(s.count / max) * 100}%`, backgroundColor: tone.solid }} />
                  </View>
                </View>
              )
            })}
          </Card>
          <SectionHeader label="Departments" />
          <Card flush>
            {d.department_load.map((dep, i, a) => (
              <View key={dep.department_id} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space[4], minHeight: 52, borderBottomWidth: i === a.length - 1 ? 0 : 1, borderBottomColor: c.border, gap: space[3] }}>
                <Text v="callout" style={{ flex: 1 }}>
                  {dep.name}
                </Text>
                <Text v="footnote" tone="muted">
                  {dep.people} people
                </Text>
                <Text v="headline" style={{ width: 40, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                  {dep.open_orders}
                </Text>
              </View>
            ))}
          </Card>
          {admin && seesSignIns(has) ? <RecentSignIns /> : null}
        </>
      )}
    </Screen>
  )
}

function TeamToday() {
  const r = useRoster()
  if (r.pending || r.error) return null
  const n = countPresence(r.rows)
  return (
    <>
      <SectionHeader label="Team today" action="See all" onAction={() => router.push('/people')} />
      <Card style={{ gap: space[3] }}>
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          <Stat label="In now" value={String(n.in)} tone="success" />
          <Stat label="Late" value={String(n.late)} tone={n.late ? 'warning' : undefined} />
          <Stat label="Not in yet" value={String(n.notIn)} />
          <Stat label="Away" value={String(n.away + n.off)} />
        </View>
        <Meter value={n.in + n.left} max={Math.max(1, r.rows.length - n.off - n.away)} />
      </Card>
    </>
  )
}

const SIGN_KINDS = new Set(['session.issued', 'session.revoked', 'sessions.revoked_all'])

function RecentSignIns() {
  const { c } = useTheme()
  const q = useSignIns()
  const list = (q.data ?? []).filter((e) => SIGN_KINDS.has(e.kind)).slice(0, 6)
  if (!list.length) return null
  return (
    <>
      <SectionHeader label="Recent sign-ins" />
      <Card flush>
        {list.map((e, i, a) => {
          const isIn = e.kind === 'session.issued'
          return (
            <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: i === a.length - 1 ? 0 : 1, borderBottomColor: c.border }}>
              <Avatar name={e.account_name ?? e.account_email ?? '?'} size={32} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text v="subhead" style={{ fontWeight: '600' }} numberOfLines={1}>
                  {e.account_name ?? e.account_email}
                </Text>
                <Text v="caption" tone="muted" numberOfLines={1}>
                  {isIn ? 'Signed in' : 'Signed out'}
                  {e.device ? ` · ${e.device}` : ''}
                </Text>
              </View>
              <Text v="subhead" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
                {clock(e.at)}
              </Text>
            </View>
          )
        })}
      </Card>
    </>
  )
}

function HrToday() {
  const { me, has } = useSession()
  const r = useRoster()
  const approvals = useApprovals(canApprove(has))
  const week = useDays(lastDays(7))
  const n = countPresence(r.rows)
  const expected = Math.max(1, r.rows.length - n.off - n.away)
  const late = r.rows.filter((x) => x.presence.key === 'late').sort((a, b) => (b.today?.late_minutes ?? 0) - (a.today?.late_minutes ?? 0))
  const notIn = r.rows.filter((x) => x.presence.key === 'notIn')
  const away = r.rows.filter((x) => ['leave', 'absent'].includes(x.presence.key))
  const missing = (week.data ?? []).filter((d) => d.status === 'missing_punch')
  const byId = new Map(r.rows.map((x) => [x.person.id, x]))
  const notice = r.rows.filter((x) => x.person.employment_status === 'on_notice')
  return (
    <Screen title="Today" subtitle={`${greeting()}, ${me?.name.split(' ')[0] ?? ''}`} refreshing={r.refreshing} onRefresh={r.refetch}>
      {r.pending ? (
        <Loading />
      ) : r.error ? (
        <Failed error={r.error} onRetry={r.refetch} />
      ) : (
        <>
          {approvals.items.length ? <Banner tone="info" icon="checkmark-done-circle-outline" text={`${approvals.items.length} ${approvals.items.length === 1 ? 'request is' : 'requests are'} waiting for your approval`} onPress={() => router.push('/approvals')} /> : null}
          <SectionHeader label="Attendance now" action="Everyone" onAction={() => router.push('/people')} />
          <Card style={{ gap: space[4] }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[2] }}>
              <Text v="largeTitle" style={{ fontVariant: ['tabular-nums'] }}>
                {n.in + n.left}
              </Text>
              <Text v="subhead" tone="muted" style={{ marginBottom: 6 }}>
                of {expected} expected are in
              </Text>
            </View>
            <Meter value={n.in + n.left} max={expected} />
            <View style={{ flexDirection: 'row', gap: space[3] }}>
              <Stat label="In now" value={String(n.in)} tone="success" detail={n.home ? `${n.home} from home` : 'All at office'} />
              <Stat label="Late" value={String(n.late)} tone={n.late ? 'warning' : undefined} />
              <Stat label="Not in yet" value={String(n.notIn)} />
              <Stat label="Away" value={String(n.away)} detail={n.off ? `${n.off} off` : undefined} />
            </View>
          </Card>
          {late.length ? (
            <>
              <SectionHeader label="Late today" count={late.length} />
              <Card flush>
                {late.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
          {notIn.length ? (
            <>
              <SectionHeader label="Not in yet" count={notIn.length} />
              <Card flush>
                {notIn.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
          {away.length ? (
            <>
              <SectionHeader label="Away today" count={away.length} />
              <Card flush>
                {away.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
          {missing.length ? (
            <>
              <SectionHeader label="Missing punches this week" count={missing.length} />
              <Card flush>
                {missing.map((d, i, a) => {
                  const x = byId.get(d.staff_member_id)
                  return x ? <PersonRow key={`${d.staff_member_id}-${d.work_on}`} row={x} sub={`${day(`${d.work_on}T12:00:00`)} · in ${clock(d.first_in)}, no ${d.missing === 'in' ? 'punch in' : 'punch out'}`} right=" " last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} /> : null
                })}
              </Card>
            </>
          ) : null}
          {notice.length ? (
            <>
              <SectionHeader label="Leaving soon" count={notice.length} />
              <Card flush>
                {notice.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} sub={x.person.left_on ? `Last day ${day(x.person.left_on)}` : 'On notice'} right=" " last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
        </>
      )}
    </Screen>
  )
}
