import { Stack, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Linking, StyleSheet, View } from 'react-native'
import { seesPersonal, seesSignIns } from '@/auth/access'
import { useSession } from '@/auth/session'
import { lastDays, useDays, usePunches, useQuality, useSignIns, useStaffHistory, useTimeWorked } from '@/data/hooks'
import type { Day, Punch, SecurityEvent, Staff, StaffEvent } from '@/data/types'
import { radius, space, statusLabel, toneOfStatus, useTheme } from '@/theme'
import { clock, day, hm, num } from '@/ui/format'
import { Avatar, Bars, Button, Card, EmptyState, Failed, Icon, KeyValue, Loading, Note, Pill, Screen, SectionHeader, Segments, Stat, StatusDot, Tabs, Text, type IconName } from '@/ui/kit'
import { useNow } from '@/ui/now'
import { presenceColor, useRoster, type RosterRow } from '@/ui/people'

type Tab = 'performance' | 'attendance' | 'signins' | 'activity'
type Span = '7' | '30'

const SIGNED_IN = new Set(['session.issued'])
const SIGNED_OUT = new Set(['session.revoked', 'sessions.revoked_all'])

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { has } = useSession()
  const r = useRoster()
  const row = r.rows.find((x) => x.person.id === id)
  const [tab, setTab] = useState<Tab>('performance')
  const [span, setSpan] = useState<Span>('7')
  if (r.pending) return <Loading />
  if (!row) return <Failed error={r.error ?? new Error('This person is not in the directory.')} onRetry={r.refetch} />
  const audit = seesSignIns(has)
  return (
    <Screen refreshing={r.refreshing} onRefresh={r.refetch}>
      <Stack.Screen options={{ title: row.person.full_name }} />
      <Header row={row} personal={seesPersonal(has)} />
      <View style={{ marginTop: space[6] }}>
        <Tabs
          options={[
            ['performance', 'Performance'],
            ['attendance', 'Attendance'],
            ['signins', audit ? 'Sign-ins' : 'Punches'],
            ['activity', 'Activity'],
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'performance' ? <Performance person={row.person} days={Number(span)} onSpan={() => setSpan(span === '7' ? '30' : '7')} /> : null}
      {tab === 'attendance' ? <Attendance person={row.person} days={Number(span)} onSpan={() => setSpan(span === '7' ? '30' : '7')} /> : null}
      {tab === 'signins' ? <SignIns person={row.person} audit={audit} /> : null}
      {tab === 'activity' ? <Activity person={row.person} audit={audit} /> : null}
      <Details row={row} />
    </Screen>
  )
}

function Header({ row, personal }: { row: RosterRow; personal: boolean }) {
  const { c } = useTheme()
  const p = row.person
  const tone = row.presence.key === 'late' ? 'warning' : row.presence.key === 'absent' || row.presence.key === 'missing' ? 'danger' : 'secondary'
  return (
    <View style={{ gap: space[4], marginTop: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
        <Avatar name={p.full_name} size={64} presence={presenceColor(row.presence, c)} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text v="title">{p.full_name}</Text>
          <Text v="subhead" tone="secondary" numberOfLines={1}>
            {row.role}
            {row.departments.length ? ` · ${row.departments.join(', ')}` : ''}
          </Text>
          <Text v="footnote" tone={tone} style={{ fontWeight: tone === 'secondary' ? '400' : '600' }}>
            {row.presence.label}
          </Text>
        </View>
      </View>
      {p.work_email || (personal && p.phone_e164) ? (
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          {personal && p.phone_e164 ? <Button label="Call" icon="call-outline" variant="secondary" size="md" style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${p.phone_e164}`)} /> : null}
          {p.work_email ? <Button label="Email" icon="mail-outline" variant="secondary" size="md" style={{ flex: 1 }} onPress={() => void Linking.openURL(`mailto:${p.work_email}`)} /> : null}
        </View>
      ) : null}
      {p.employment_status === 'on_notice' ? <Note title="On notice" text={`${p.left_on ? `Last day ${day(p.left_on)}.` : ''}${p.leaving_reason_note ? ` ${p.leaving_reason_note}` : ''}`.trim() || 'Leaving the company.'} /> : null}
    </View>
  )
}

function Details({ row }: { row: RosterRow }) {
  const p = row.person
  const now = useNow()
  const joined = new Date(p.joined_on)
  const months = Math.max(0, Math.round((now - joined.getTime()) / (30.44 * 86_400_000)))
  const tenure = months >= 12 ? `${Math.floor(months / 12)} yr${months >= 24 ? 's' : ''}${months % 12 ? ` ${months % 12} mo` : ''}` : `${months} mo`
  return (
    <>
      <SectionHeader label="Details" />
      <Card flush>
        <KeyValue label="Employee code" value={p.employee_code ?? '—'} />
        <KeyValue label="Joined" value={`${joined.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })} · ${tenure}`} />
        <KeyValue label="Daily target" value={p.daily_target_count ? `${p.daily_target_count} orders` : 'No order target'} />
        <KeyValue label="Today" value={row.presence.detail} last={!p.work_email} />
        {p.work_email ? <KeyValue label="Email" value={p.work_email} last /> : null}
      </Card>
    </>
  )
}

const workdays = (list: Day[]) => list.filter((d) => d.status !== 'rest' && d.status !== 'upcoming' && !d.holiday)

const minutesOfDay = (iso: string) => {
  const d = new Date(iso)
  return d.getHours() * 60 + d.getMinutes()
}

const clockOfMinutes = (m: number) => {
  const d = new Date()
  d.setHours(Math.floor(m / 60), Math.round(m % 60), 0, 0)
  return clock(d.toISOString())
}

function Performance({ person, days, onSpan }: { person: Staff; days: number; onSpan: () => void }) {
  const { c } = useTheme()
  const range = lastDays(days)
  const acc = person.account_id ?? ''
  const dq = useDays(range, person.id)
  const tw = useTimeWorked(range, acc, !!acc)
  const ql = useQuality(range, acc, !!acc)
  if (dq.isPending) return <Loading />
  if (dq.error) return <Failed error={dq.error} onRetry={() => void dq.refetch()} />
  const list = [...(dq.data ?? [])].sort((a, b) => a.work_on.localeCompare(b.work_on))
  const worked = workdays(list)
  const present = worked.filter((d) => d.first_in)
  const late = present.filter((d) => d.late_minutes > 0)
  const firstIns = present.map((d) => minutesOfDay(d.first_in!))
  const avgIn = firstIns.length ? firstIns.reduce((a, b) => a + b, 0) / firstIns.length : null
  const minutes = present.reduce((n, d) => n + d.worked_minutes, 0)
  const overtime = present.reduce((n, d) => n + d.overtime_minutes, 0)
  const orders = (tw.data ?? []).reduce((n, t) => n + t.orders, 0)
  const onOrders = (tw.data ?? []).reduce((n, t) => n + t.seconds, 0) / 60
  const target = person.daily_target_count * present.length
  const q = ql.data?.[0]
  const score = q?.score ?? q?.overall
  const chart = list.slice(-7).map((d) => ({
    label: new Date(`${d.work_on}T12:00:00`).toLocaleDateString([], { weekday: 'narrow' }),
    value: d.status === 'missing_punch' ? 1 : d.worked_minutes / 60,
    tone: d.status === 'missing_punch' ? c.danger : d.late_minutes > 0 ? c.warning : undefined,
  }))
  return (
    <View>
      {person.daily_target_count ? (
        <>
          <SectionHeader label="Output" action={`Last ${days} days`} onAction={onSpan} />
          <Card style={{ gap: space[5] }}>
            <View style={{ flexDirection: 'row', gap: space[3] }}>
              <Stat label="Orders done" value={String(orders)} detail={target ? `Target ${target}` : undefined} tone={target ? (orders >= target ? 'success' : orders >= target * 0.85 ? 'warning' : 'danger') : undefined} />
              <Stat label="Per day" value={present.length ? num(orders / present.length) : '—'} detail={`Target ${person.daily_target_count}`} />
              <Stat label="Quality" value={score == null ? '—' : `${num(score)}%`} detail={q ? `${q.defects} ${q.defects === 1 ? 'defect' : 'defects'}` : undefined} tone={score == null ? undefined : Number(score) >= 97 ? 'success' : Number(score) >= 93 ? 'warning' : 'danger'} />
            </View>
            {(tw.data ?? []).length ? (
              <View style={{ gap: space[3] }}>
                <Text v="footnote" tone="secondary" style={{ fontWeight: '500' }}>
                  Time on orders by stage
                </Text>
                <Segments parts={(tw.data ?? []).map((t) => ({ value: t.seconds, color: c.stage[toneOfStatus(t.stage)].solid }))} />
                <View style={{ gap: space[2] }}>
                  {(tw.data ?? []).map((t) => (
                    <View key={t.stage} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.stage[toneOfStatus(t.stage)].solid }} />
                      <Text v="subhead" style={{ flex: 1 }}>
                        {statusLabel(t.stage)}
                      </Text>
                      <Text v="subhead" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                        {t.orders} orders · {hm(t.seconds / 60)}
                      </Text>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </Card>
        </>
      ) : null}
      <SectionHeader label="Hours worked" action={person.daily_target_count ? undefined : `Last ${days} days`} onAction={onSpan} />
      <Card style={{ gap: space[4] }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text v="figure">{hm(minutes).replace(' 00m', 'h')}</Text>
          <Text v="subhead" tone="secondary">
            over {present.length} {present.length === 1 ? 'day' : 'days'}
          </Text>
        </View>
        <Bars data={chart} target={9} height={120} />
        <View style={{ flexDirection: 'row', gap: space[4] }}>
          <Legend color={c.text} label="On time" />
          <Legend color={c.warning} label="Late" />
          <Legend color={c.danger} label="Missing punch" />
        </View>
      </Card>
      <SectionHeader label="Attendance" />
      <Card flush>
        <KeyValue label="Days present" value={`${present.length} of ${worked.length}`} />
        <KeyValue label="Late arrivals" value={String(late.length)} tone={late.length ? 'warning' : undefined} />
        <KeyValue label="Usual first in" value={avgIn === null ? '—' : clockOfMinutes(avgIn)} />
        <KeyValue label="Time on orders" value={onOrders ? hm(onOrders) : '—'} />
        <KeyValue label="Overtime" value={overtime ? hm(overtime) : 'None'} last />
      </Card>
    </View>
  )
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <StatusDot color={color} />
      <Text v="caption" tone="muted">
        {label}
      </Text>
    </View>
  )
}

function Attendance({ person, days, onSpan }: { person: Staff; days: number; onSpan: () => void }) {
  const { c } = useTheme()
  const dq = useDays(lastDays(days), person.id)
  if (dq.isPending) return <Loading />
  if (dq.error) return <Failed error={dq.error} onRetry={() => void dq.refetch()} />
  const list = [...(dq.data ?? [])].sort((a, b) => b.work_on.localeCompare(a.work_on))
  return (
    <View>
      <SectionHeader label="Day by day" count={list.length} action={`Last ${days} days`} onAction={onSpan} />
      <Card flush>
        {list.map((d, i, a) => {
          const tag: [string, 'success' | 'warning' | 'danger' | 'info' | 'neutral'] | null =
            d.status === 'rest' ? ['Rest day', 'neutral'] : d.status === 'absent' ? ['Absent', 'danger'] : d.status === 'missing_punch' ? ['Missing punch', 'danger'] : d.status === 'upcoming' ? ['Not in yet', 'neutral'] : d.late_minutes ? [`Late ${d.late_minutes}m`, 'warning'] : null
          return (
            <View key={d.work_on} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], marginLeft: space[4], paddingRight: space[4], paddingVertical: space[3], borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
              <View style={{ width: 92 }}>
                <Text v="subhead" style={{ fontWeight: '500' }}>
                  {day(`${d.work_on}T12:00:00`)}
                </Text>
                <Text v="caption" tone="muted">
                  {d.shift_name ?? 'No shift'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text v="subhead" style={{ fontVariant: ['tabular-nums'] }}>
                  {d.first_in ? `${clock(d.first_in)} – ${d.last_out ? clock(d.last_out) : d.status === 'in_progress' ? 'now' : '?'}` : '—'}
                </Text>
                <Text v="caption" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
                  {d.worked_minutes ? `${hm(d.worked_minutes)} worked${d.overtime_minutes ? ` · ${hm(d.overtime_minutes)} over` : ''}` : ' '}
                </Text>
              </View>
              {tag ? <Pill label={tag[0]} tone={tag[1]} /> : null}
            </View>
          )
        })}
      </Card>
    </View>
  )
}

type Entry = { at: string; icon: IconName; tone: string; title: string; detail?: string }

const groupByDay = (entries: Entry[]) => {
  const out = new Map<string, Entry[]>()
  for (const e of [...entries].sort((a, b) => b.at.localeCompare(a.at))) {
    const k = new Date(e.at).toDateString()
    out.set(k, [...(out.get(k) ?? []), e])
  }
  return [...out.entries()]
}

function Timeline({ entries, empty }: { entries: Entry[]; empty: string }) {
  const { c } = useTheme()
  if (!entries.length) return <EmptyState icon="time-outline" title="Nothing yet" text={empty} />
  return (
    <View>
      {groupByDay(entries).map(([k, list]) => (
        <View key={k}>
          <SectionHeader label={day(list[0]!.at)} />
          <Card flush>
            {list.map((e, i, a) => (
              <View key={`${e.at}-${i}`} style={{ flexDirection: 'row', gap: space[3], paddingLeft: space[4], alignItems: 'center' }}>
                <View style={{ width: 32, height: 32, borderRadius: radius.dot, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={e.icon} size={16} color={e.tone} />
                </View>
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[3], paddingVertical: 12, paddingRight: space[4], borderBottomWidth: i === a.length - 1 ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text v="subhead" style={{ fontWeight: '500' }}>
                    {e.title}
                  </Text>
                  {e.detail ? (
                    <Text v="footnote" tone="muted" numberOfLines={1}>
                      {e.detail}
                    </Text>
                  ) : null}
                </View>
                <Text v="subhead" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                  {clock(e.at)}
                </Text>
                </View>
              </View>
            ))}
          </Card>
        </View>
      ))}
    </View>
  )
}

function useSignInEntries(person: Staff, audit: boolean) {
  const { c } = useTheme()
  const q = useSignIns(person.account_id ?? undefined, audit && !!person.account_id)
  const entries: Entry[] = (q.data ?? [])
    .filter((e: SecurityEvent) => SIGNED_IN.has(e.kind) || SIGNED_OUT.has(e.kind))
    .map((e) => ({
      at: e.at,
      icon: SIGNED_IN.has(e.kind) ? 'log-in-outline' : 'log-out-outline',
      tone: SIGNED_IN.has(e.kind) ? c.success : c.textSecondary,
      title: SIGNED_IN.has(e.kind) ? 'Signed in to Title CRM' : e.kind === 'sessions.revoked_all' ? 'Signed out everywhere' : 'Signed out',
      detail: [e.device, e.ip_address].filter(Boolean).join(' · ') || undefined,
    }))
  return { q, entries }
}

function usePunchEntries(person: Staff, days: number) {
  const { c } = useTheme()
  const q = usePunches(lastDays(days), person.id)
  const entries: Entry[] = (q.data ?? []).map((p: Punch) => ({
    at: p.punched_at,
    icon: p.direction === 'in' ? 'enter-outline' : 'exit-outline',
    tone: p.direction === 'in' ? c.success : c.textSecondary,
    title: p.direction === 'in' ? 'Punched in' : 'Punched out',
    detail: [p.site_id ? 'At the office' : 'Remote', p.source === 'mobile' ? 'phone' : p.source, p.flag_reason ? (p.flag_reason === 'outside_site' ? 'outside the office area' : 'no location') : null].filter(Boolean).join(' · '),
  }))
  return { q, entries }
}

function SignIns({ person, audit }: { person: Staff; audit: boolean }) {
  const s = useSignInEntries(person, audit)
  const p = usePunchEntries(person, 14)
  if (audit) {
    if (s.q.isPending) return <Loading />
    if (s.q.error) return <Failed error={s.q.error} onRetry={() => void s.q.refetch()} />
    return <Timeline entries={s.entries.slice(0, 60)} empty="No sign-ins in the last 30 days." />
  }
  return (
    <View style={{ marginTop: space[5] }}>
      <Note text="App sign-in history is kept for admins. These are the attendance punches, which show when they started and finished work." />
      {p.q.isPending ? <Loading /> : p.q.error ? <Failed error={p.q.error} onRetry={() => void p.q.refetch()} /> : <Timeline entries={p.entries} empty="No punches in the last 14 days." />}
    </View>
  )
}

const EVENT_TEXT: Partial<Record<StaffEvent['kind'], [string, IconName]>> = {
  created: ['Added to the team', 'person-add-outline'],
  changed: ['Details changed', 'create-outline'],
  invited: ['Invited to Title CRM', 'mail-outline'],
  role_changed: ['Role changed', 'shield-outline'],
  pay_changed: ['Pay changed', 'cash-outline'],
  on_notice: ['Put on notice', 'exit-outline'],
  left: ['Left the company', 'exit-outline'],
  reactivated: ['Came back', 'refresh-outline'],
}

function Activity({ person, audit }: { person: Staff; audit: boolean }) {
  const { c } = useTheme()
  const s = useSignInEntries(person, audit)
  const p = usePunchEntries(person, 7)
  const h = useStaffHistory(person.id)
  const now = useNow()
  if (p.q.isPending || h.isPending) return <Loading />
  const week = now - 7 * 86_400_000
  const history: Entry[] = (h.data ?? []).flatMap((e) => {
    const t = EVENT_TEXT[e.kind]
    return t ? [{ at: e.occurred_at, icon: t[1], tone: c.textSecondary, title: t[0] }] : []
  })
  const entries = [...p.entries, ...s.entries.filter((e) => Date.parse(e.at) >= week), ...history]
  return <Timeline entries={entries} empty="No activity recorded." />
}
