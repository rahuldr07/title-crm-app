import { router } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'
import { canApprove, roleKind, seesSignIns } from '@/auth/access'
import { useSession } from '@/auth/session'
import { lastDays, useApprovals, useDashboard, useDays, useNotifications, useOrders, useSignIns } from '@/data/hooks'
import type { Order } from '@/data/types'
import { layout, space, statusLabel, toneOfStatus, useTheme } from '@/theme'
import { clock, day, due, greeting } from '@/ui/format'
import { Attention, Avatar, Button, Icon, Card, EmptyState, Failed, Hero, Kpi, Legend, Loading, Meter, Note, Screen, SectionHeader, Segments, Stat, StatusDot, Text } from '@/ui/kit'
import { countPresence, PersonRow, useRoster } from '@/ui/people'
import { useNow } from '@/ui/now'
import { SearchEntry, searchHint } from '@/ui/search'
import { OrderRow, StageBar } from '@/ui/orders'

export default function Home() {
  const { has } = useSession()
  const kind = roleKind(has)
  if (kind === 'hr') return <HrToday />
  return kind === 'staff' ? <MyWork /> : <Overview admin={kind === 'admin'} />
}

const DAILY_TARGET = 12

function MyWork() {
  const { me, has } = useSession()
  const mine = useOrders({ view: 'mine_now' })
  const done = useOrders({ view: 'finished' })
  const rows = mine.data?.rows ?? []
  const now = rows.find((o) => o.holder_state === 'working') ?? null
  const waiting = rows.filter((o) => o.status === 'on_hold')
  const next = rows.filter((o) => o !== now && o.status !== 'on_hold')
  const finished = done.data?.total ?? 0
  return (
    <Screen title="My work" icon="briefcase-outline" subtitle={`${greeting()}, ${me?.name.split(' ')[0] ?? ''}`} status={waiting.length ? `${waiting.length} on hold` : undefined} right={<MeButton />} refreshing={mine.isRefetching} onRefresh={() => void mine.refetch()}>
      <SearchEntry hint={searchHint(has)} />
      {mine.isPending ? (
        <Loading />
      ) : mine.error ? (
        <Failed error={mine.error} onRetry={() => void mine.refetch()} />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          <NowCard order={now} queued={next.length} />
          <Card style={{ gap: space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <Text v="footnote" tone="secondary" style={{ fontWeight: '500', flex: 1 }}>
                Finished today
              </Text>
              <Text v="footnote" tone={finished >= DAILY_TARGET ? 'success' : 'muted'} style={{ fontWeight: finished >= DAILY_TARGET ? '600' : '400' }}>
                {finished >= DAILY_TARGET ? 'Target reached' : `${DAILY_TARGET - finished} to go`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
              <Text v="figure">{String(finished)}</Text>
              <Text v="subhead" tone="secondary">
                of {DAILY_TARGET} orders
              </Text>
            </View>
            <Meter value={finished} max={DAILY_TARGET} />
          </Card>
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
        </View>
      )}
    </Screen>
  )
}

function NowCard({ order, queued }: { order: Order | null; queued: number }) {
  const now = useNow()
  const { c } = useTheme()
  if (!order)
    return (
      <Card hero>
        <EmptyState icon="cafe-outline" title="Nothing in hand" text={queued ? 'Pick the next order from your queue.' : 'New work appears here when a lead assigns it.'} />
      </Card>
    )
  const d = due(order)
  const step = order.stages.find((s) => s.status === 'in_progress')
  const mins = step?.working_since ? Math.round((now - Date.parse(step.working_since)) / 60000) : 0
  return (
    <Card hero style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <StatusDot color={c.success} />
        <Text v="footnote" tone="secondary" style={{ fontWeight: '500', flex: 1 }}>
          Working now · {mins}m
        </Text>
        <Text v="footnote" tone={d.tone === 'muted' ? 'muted' : d.tone} style={{ fontWeight: '600' }}>
          {d.text}
        </Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text v="title" numberOfLines={2} style={{ fontVariant: ['tabular-nums'] }}>
          {order.client_file_number}
        </Text>
        <Text v="subhead" tone="secondary" numberOfLines={1}>
          {order.property_street}, {order.property_city}
        </Text>
        <Text v="footnote" tone="muted" numberOfLines={1}>
          {order.client_name} · {order.county_id} County, {order.property_state}
        </Text>
      </View>
      <StageBar order={order} />
      {order.sent_back ? <Note title="Returned by QC" text="Open the order to see what to fix." /> : null}
      <Button label={`Continue ${statusLabel(order.status).toLowerCase()}`} onPress={() => router.push(`/orders/${order.id}`)} />
    </Card>
  )
}

const pct = (bps: number | null) => (bps === null ? '—' : `${(bps / 100).toFixed(1)}%`)

function Overview({ admin }: { admin: boolean }) {
  const { has } = useSession()
  const approvals = useApprovals(canApprove(has))
  const { c } = useTheme()
  const q = useDashboard()
  const d = q.data
  return (
    <Screen title="Overview" icon="grid-outline" subtitle={today()} status={approvals.items.length ? `${approvals.items.length} ${approvals.items.length === 1 ? 'needs' : 'need'} you` : undefined} right={<MeButton />} refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <SearchEntry hint={searchHint(has)} />
      {q.isPending ? (
        <Loading />
      ) : !d ? (
        <Failed error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          <Hero label="Open orders" value={String(d.open_orders)} detail={`${d.due_within_4h} due in the next 4 hours`} onPress={() => router.push('/orders')}>
            <Segments height={10} parts={d.open_by_status.map((s) => ({ value: s.count, color: c.stage[toneOfStatus(s.status)].solid }))} />
            <Legend items={d.open_by_status.map((s) => ({ label: statusLabel(s.status), value: s.count, color: c.stage[toneOfStatus(s.status)].solid }))} />
          </Hero>
          <Attention
            items={[
              ...(d.past_due ? [{ key: 'late', tone: 'danger' as const, text: d.past_due === 1 ? 'Order past its due time' : 'Orders past their due time', count: d.past_due, onPress: () => router.push({ pathname: '/orders', params: { view: 'late' } }) }] : []),
              ...(d.unassigned ? [{ key: 'nobody', tone: 'warning' as const, text: 'Orders with nobody on them', count: d.unassigned, onPress: () => router.push({ pathname: '/orders', params: { view: 'nobody' } }) }] : []),
              ...(approvals.items.length ? [{ key: 'approvals', tone: 'neutral' as const, text: 'Requests waiting for you', count: approvals.items.length, onPress: () => router.push('/approvals') }] : []),
            ]}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: layout.cardGap }}>
            <Kpi label="Received today" value={String(d.throughput.received_today)} detail={`${d.throughput.received_week} this week`} />
            <Kpi label="Sent today" value={String(d.throughput.delivered_today)} detail={`${d.throughput.delivered_week} this week`} />
            <Kpi label="Late" value={String(d.past_due)} tone={d.past_due ? 'danger' : undefined} detail={d.past_due ? 'Needs a push' : 'All on time'} onPress={() => router.push({ pathname: '/orders', params: { view: 'late' } })} />
            <Kpi label="On time this week" value={pct(d.on_time.rate_bps)} detail={`Target ${(d.on_time.target_bps / 100).toFixed(0)}%`} tone={d.on_time.meets_target === false ? 'warning' : d.on_time.meets_target ? 'success' : undefined} />
          </View>
          <TeamToday />
          <SectionHeader label="Departments" />
          <Card flush>
            {d.department_load.map((dep, i, a) => (
              <View key={dep.department_id} style={{ marginLeft: space[4], paddingRight: space[4], paddingVertical: 14, borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, gap: space[2] }}>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space[2] }}>
                  <Text v="body" style={{ flex: 1, fontWeight: '500' }}>
                    {dep.name}
                  </Text>
                  <Text v="footnote" tone="muted">
                    {dep.people} people
                  </Text>
                  <Text v="headline" style={{ width: 32, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
                    {dep.open_orders}
                  </Text>
                </View>
                <Meter value={dep.open_orders} max={Math.max(1, ...a.map((x) => x.open_orders))} height={4} />
              </View>
            ))}
          </Card>
          {admin && seesSignIns(has) ? <RecentSignIns /> : null}
        </View>
      )}
    </Screen>
  )
}

function TeamToday() {
  const { c } = useTheme()
  const r = useRoster()
  if (r.pending || r.error) return null
  const n = countPresence(r.rows)
  return (
    <>
      <SectionHeader label="Team today" action="Everyone" onAction={() => router.push('/people')} />
      <Card style={{ gap: space[4] }}>
        <Segments
          parts={[
            { value: n.in - n.late + n.left, color: c.success },
            { value: n.late, color: c.warning },
            { value: n.notIn, color: c.borderStrong },
            { value: n.away, color: c.surfaceMuted },
          ]}
        />
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          <Stat label="In" value={String(n.in + n.left)} />
          <Stat label="Late" value={String(n.late)} />
          <Stat label="Not in yet" value={String(n.notIn)} />
          <Stat label="Away" value={String(n.away + n.off)} />
        </View>
      </Card>
    </>
  )
}

function MeButton() {
  const { me } = useSession()
  const { c } = useTheme()
  const n = useNotifications()
  const unread = n.data?.unread_count ?? 0
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
      <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Notifications, ${unread} new` : 'Notifications'} onPress={() => router.push('/more/notifications')} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name="notifications-outline" size={22} color={c.text} />
        {unread ? <View style={{ position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 9, backgroundColor: c.accent, borderWidth: 1.5, borderColor: c.surface }} /> : null}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Your account" onPress={() => router.push('/more')} hitSlop={8}>
        <Avatar name={me?.name ?? '?'} size={44} />
      </Pressable>
    </View>
  )
}

const today = () => new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })

const SIGN_KINDS = new Set(['session.issued', 'session.revoked', 'sessions.revoked_all'])

function RecentSignIns() {
  const { c } = useTheme()
  const q = useSignIns()
  const list = (q.data ?? []).filter((e) => SIGN_KINDS.has(e.kind)).slice(0, 5)
  if (!list.length) return null
  return (
    <>
      <SectionHeader label="Recent sign-ins" action="All" onAction={() => router.push('/more/sign-ins')} />
      <Card flush>
        {list.map((e, i, a) => {
          const isIn = e.kind === 'session.issued'
          return (
            <View key={e.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingLeft: space[4] }}>
              <Avatar name={e.account_name ?? e.account_email ?? '?'} size={36} />
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 12, paddingRight: space[4], borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text v="body" style={{ fontWeight: '500' }} numberOfLines={1}>
                    {e.account_name ?? e.account_email}
                  </Text>
                  <Text v="footnote" tone="muted" numberOfLines={1}>
                    {e.device ?? 'Unknown device'}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text v="subhead" style={{ fontVariant: ['tabular-nums'] }}>
                    {clock(e.at)}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <StatusDot color={isIn ? c.success : c.borderStrong} size={6} />
                    <Text v="caption" tone="muted">
                      {isIn ? 'In' : 'Out'}
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          )
        })}
      </Card>
    </>
  )
}

function HrToday() {
  const { has } = useSession()
  const { c } = useTheme()
  const r = useRoster()
  const approvals = useApprovals(canApprove(has))
  const week = useDays(lastDays(7))
  const n = countPresence(r.rows)
  const expected = Math.max(1, r.rows.length - n.off - n.away)
  const late = r.rows.filter((x) => x.presence.key === 'late').sort((a, b) => (b.today?.late_minutes ?? 0) - (a.today?.late_minutes ?? 0))
  const notIn = r.rows.filter((x) => x.presence.key === 'notIn')
  const away = r.rows.filter((x) => ['leave', 'absent'].includes(x.presence.key))
  const exceptions = [...late, ...away.filter((x) => x.presence.key === 'absent'), ...notIn, ...away.filter((x) => x.presence.key === 'leave')]
  const missing = (week.data ?? []).filter((d) => d.status === 'missing_punch')
  const byId = new Map(r.rows.map((x) => [x.person.id, x]))
  const notice = r.rows.filter((x) => x.person.employment_status === 'on_notice')
  return (
    <Screen title="Today" icon="today-outline" subtitle={today()} status={approvals.items.length ? `${approvals.items.length} ${approvals.items.length === 1 ? 'needs' : 'need'} you` : undefined} right={<MeButton />} refreshing={r.refreshing} onRefresh={r.refetch}>
      <SearchEntry hint={searchHint(has)} />
      {r.pending ? (
        <Loading />
      ) : r.error ? (
        <Failed error={r.error} onRetry={r.refetch} />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          <Hero label="Attendance now" value={String(n.in + n.left)} unit={`of ${expected} in`} detail={n.home ? `${n.home} working from home` : 'Everyone in is at the office'} onPress={() => router.push('/people')}>
            <Segments
              height={10}
              parts={[
                { value: n.in - n.late + n.left, color: c.success },
                { value: n.late, color: c.warning },
                { value: n.notIn, color: c.borderStrong },
                { value: n.away, color: c.danger },
              ]}
            />
            <Legend
              items={[
                { label: 'On time', value: n.in - n.late + n.left, color: c.success },
                { label: 'Late', value: n.late, color: c.warning },
                { label: 'Not in yet', value: n.notIn, color: c.borderStrong },
                { label: 'Away', value: n.away, color: c.danger },
              ]}
            />
          </Hero>
          <Attention
            items={[
              ...(approvals.items.length ? [{ key: 'approvals', tone: 'neutral' as const, text: 'Requests waiting for you', count: approvals.items.length, onPress: () => router.push('/approvals') }] : []),
              ...(missing.length ? [{ key: 'missing', tone: 'danger' as const, text: 'Missing punches this week', count: missing.length }] : []),
              ...(late.length ? [{ key: 'late', tone: 'warning' as const, text: 'Late in today', count: late.length }] : []),
            ]}
          />
          {exceptions.length ? (
            <>
              <SectionHeader label="Not on time" count={exceptions.length} action="Everyone" onAction={() => router.push('/people')} />
              <Card flush>
                {exceptions.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
          {missing.length ? (
            <>
              <SectionHeader label="Missing punches" count={missing.length} />
              <Card flush>
                {missing.map((d, i, a) => {
                  const x = byId.get(d.staff_member_id)
                  return x ? <PersonRow key={`${d.staff_member_id}-${d.work_on}`} row={x} sub={`${day(`${d.work_on}T12:00:00`)} · no ${d.missing === 'in' ? 'punch in' : 'punch out'}`} right={`In ${clock(d.first_in)}`} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} /> : null
                })}
              </Card>
            </>
          ) : null}
          {notice.length ? (
            <>
              <SectionHeader label="Leaving soon" count={notice.length} />
              <Card flush>
                {notice.map((x, i, a) => (
                  <PersonRow key={x.person.id} row={x} sub={x.role} right={x.person.left_on ? `Last day ${day(x.person.left_on)}` : 'On notice'} last={i === a.length - 1} onPress={() => router.push(`/people/${x.person.id}`)} />
                ))}
              </Card>
            </>
          ) : null}
        </View>
      )}
    </Screen>
  )
}
