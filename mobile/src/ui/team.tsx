import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import Reanimated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { useDesk, useLoadToday } from '@/data/hooks'
import type { DeskPerson, LoadRow } from '@/data/types'
import { radius, space, useTheme, type StageTone } from '@/theme'
import { stageName } from '@/ui/assign'
import { clock } from '@/ui/format'
import { type IconName, Card, EmptyState, Failed, FilterChip, Icon, ListRow, Loading, Pill, SearchBar, SectionHeader, Sheet, Text } from '@/ui/kit'
import { useNow } from '@/ui/now'
import { feel } from '@/ui/haptics'

type View4 = 'all' | 'look' | 'working' | 'away'
type Tone = 'success' | 'warning' | 'danger' | 'neutral'

const VIEWS: [View4, string][] = [
  ['all', 'Everyone else'],
  ['look', 'Needs a look'],
  ['working', 'Checked in now'],
  ['away', 'Away today'],
]

const span = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000))
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`
}

const IDLE_LOOK = 20 * 60_000

type Row = {
  id: string
  name: string
  dept: string
  state: [string, Tone]
  look: boolean
  working: boolean
  away: boolean
  on: { id: string; number: string; sub: string } | null
  checkpoint: { at: string; rel: string; late: boolean } | null
  todo: number
  done: number
  behind: number
}

function rowOf(p: DeskPerson, names: Map<string, string>, now: number): Row {
  const cp = p.working?.checkpoint_at ? new Date(p.working.checkpoint_at).getTime() : null
  const late = cp !== null && cp < now
  const idleFor = p.last_action_at ? now - new Date(p.last_action_at).getTime() : 0
  const state: [string, Tone] =
    late && p.state === 'working'
      ? ['Past checkpoint', 'danger']
      : p.state === 'working'
        ? [`Working ${span(now - new Date(p.working?.since ?? now).getTime())}`, 'success']
        : p.state === 'idle'
          ? [`Idle ${span(idleFor)}`, 'warning']
          : p.state === 'waiting'
            ? ['Nothing on the desk', 'warning']
            : p.state === 'leave'
              ? ['On leave', 'neutral']
              : p.state === 'done'
                ? ['Done for the day', 'neutral']
                : ['Not checked in', 'neutral']
  const away = p.state === 'off' || p.state === 'leave' || p.state === 'done'
  return {
    id: p.account_id,
    name: p.name,
    dept: p.department_ids.map((d) => names.get(d) ?? d).join(', ') || 'No department',
    state,
    look: (late && p.state === 'working') || p.state === 'waiting' || (p.state === 'idle' && idleFor > IDLE_LOOK) || p.behind > 0,
    working: !away,
    away,
    on: p.working ? { id: p.working.order_id, number: p.working.number, sub: `${stageName(p.working.stage)} · ${p.working.address}` } : null,
    checkpoint: cp !== null && p.working?.checkpoint_at ? { at: clock(p.working.checkpoint_at), rel: late ? `${span(now - cp)} past` : `in ${span(cp - now)}`, late } : null,
    todo: p.to_do,
    done: p.finished_today,
    behind: p.behind,
  }
}

const rank = (r: Row) => (r.look ? 0 : r.working ? 1 : r.away ? 3 : 2)

export function TeamNow({ lead }: { lead: boolean }) {
  const { c } = useTheme()
  const now = useNow()
  const [dept, setDept] = useState<string | undefined>(undefined)
  const desk = useDesk(dept)
  const [view, setView] = useState<View4>('all')
  const [q, setQ] = useState('')
  const [picking, setPicking] = useState(false)
  if (desk.isPending) return <Loading />
  if (desk.error) return <Failed error={desk.error} onRetry={() => void desk.refetch()} />
  const names = new Map(desk.data.departments.map((d) => [d.id, d.name]))
  const all = desk.data.people.map((p) => rowOf(p, names, now)).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
  const count = (v: View4) => all.filter((r) => v === 'all' || r[v]).length
  const needle = q.trim().toLowerCase()
  const rows = all.filter((r) => (view === 'all' || r[view]) && (!needle || r.name.toLowerCase().includes(needle) || r.dept.toLowerCase().includes(needle)))
  const deptName = dept ? names.get(dept) : undefined
  return (
    <View style={{ gap: space[3], marginTop: space[4] }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space[5] }} contentContainerStyle={{ gap: space[2], paddingHorizontal: space[5], paddingVertical: 2 }}>
        {VIEWS.map(([k, label]) => (
          <FilterChip key={k} label={label} count={count(k)} on={view === k} onPress={() => setView(k)} />
        ))}
        {lead ? <FilterChip label={deptName ?? 'Department'} icon="funnel-outline" on={!!dept} onPress={() => setPicking(true)} /> : null}
      </ScrollView>
      <SearchBar value={q} onChange={setQ} placeholder="Search people" />
      {!rows.length ? (
        <EmptyState icon="people-outline" title={needle ? 'Nobody by that name' : 'Nobody here'} text={needle ? 'Try part of a first name, or clear the search.' : 'Team lists the people whose work you check. Try another view.'} />
      ) : (
        <Card flush>
          {rows.map((r, i) => (
            <Pressable
              key={r.id}
              disabled={!r.on}
              onPress={() => r.on && router.push(`/orders/${r.on.id}`)}
              style={({ pressed }) => ({ paddingHorizontal: space[4], paddingVertical: space[3], gap: space[2], borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}
            >
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3] }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text v="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
                    {r.name}
                  </Text>
                  <Text v="footnote" tone="secondary" numberOfLines={1}>
                    {r.dept}
                  </Text>
                </View>
                <Pill label={r.state[0]} tone={r.state[1]} dot />
              </View>
              {r.on ? (
                <View style={{ flexDirection: 'row', gap: space[3] }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text v="footnote" style={{ fontWeight: '600' }} numberOfLines={1}>
                      {`On ${r.on.number}`}
                    </Text>
                    <Text v="caption" tone="secondary" numberOfLines={1}>
                      {r.on.sub}
                    </Text>
                  </View>
                  {r.checkpoint ? (
                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      <Text v="footnote" style={{ fontWeight: '500', fontVariant: ['tabular-nums'] }}>
                        {r.checkpoint.at}
                      </Text>
                      <Text v="caption" tone={r.checkpoint.late ? 'danger' : 'secondary'}>
                        {r.checkpoint.rel}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                <Text v="footnote" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>{`${r.todo} to do`}</Text>
                <Text v="footnote" tone="secondary" style={{ flex: 1, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                  {`${r.done} done today`}
                </Text>
                {r.behind ? <Pill label={`${r.behind} behind`} tone="danger" /> : null}
              </View>
            </Pressable>
          ))}
        </Card>
      )}
      {lead ? (
        <Sheet open={picking} onClose={() => setPicking(false)} title="Department" subtitle="Show the people in one department.">
          <Card flush>
            {[{ id: '', name: 'Every department' }, ...desk.data.departments].map((d, i, a) => (
              <ListRow
                key={d.id || 'all'}
                title={d.name}
                trailing={(dept ?? '') === d.id ? <Icon name="checkmark" size={18} color={c.accent} /> : undefined}
                onPress={() => {
                  feel('pick')
                  setDept(d.id || undefined)
                  setPicking(false)
                }}
                last={i === a.length - 1}
              />
            ))}
          </Card>
        </Sheet>
      ) : null}
    </View>
  )
}

const TONE: Record<string, StageTone> = { Search: 'search', 'Search QC': 'searchQc', Typing: 'typing', 'Typing QC': 'typingQc', Delivery: 'rts', RTS: 'rts', search: 'search', search_qc: 'searchQc', typing: 'typing', typing_qc: 'typingQc', rts: 'rts' }

const loadText = (load: number, target: number) => (target > 0 ? `${load} of ${target}` : String(load))
const personRoom = (r: LoadRow) => (r.target <= 0 ? 'no target set' : r.target > r.load ? `room for ${r.target - r.load}` : 'At target')

function deptLoad(rows: LoadRow[]) {
  return [...new Set(rows.map((r) => r.dept))].map((dept) => {
    const all = rows.filter((r) => r.dept === dept)
    const inn = all.filter((r) => !r.away)
    const load = inn.reduce((n, r) => n + r.load, 0)
    const target = inn.reduce((n, r) => n + r.target, 0)
    const room = !inn.length ? 'Nobody available' : target <= 0 ? 'No target set' : target > load ? `Room for ${target - load}` : 'Full'
    return { dept, all, inn, load, target, room }
  })
}

export function TeamLoad() {
  const { c } = useTheme()
  const q = useLoadToday()
  if (q.isPending) return <Loading />
  if (q.error) return <Failed error={q.error} onRetry={() => void q.refetch()} />
  const groups = deptLoad(q.data)
  const carry = c.textSecondary
  const anyCarried = q.data.some((r) => r.carried > 0)
  return (
    <View style={{ marginTop: space[4] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        {groups.map((g) => {
          const t = c.stage[TONE[g.dept] ?? 'search']
          return (
            <View key={g.dept} style={{ width: '48.6%', borderRadius: radius.card, backgroundColor: t.soft, padding: space[4], gap: 4 }}>
              <Text v="caption" style={{ color: t.text, fontWeight: '600' }} numberOfLines={1}>
                {g.dept}
              </Text>
              <Text v="title" style={{ color: c.text, fontVariant: ['tabular-nums'] }}>
                {loadText(g.load, g.target)}
              </Text>
              <Text v="caption" tone="secondary" numberOfLines={2}>{`${g.room} · ${g.inn.length} of ${g.all.length} in`}</Text>
            </View>
          )
        })}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4], marginTop: space[4] }}>
        {anyCarried ? <Key color={carry} label="Carried in from yesterday" /> : null}
        <Key color={c.accent} label="Given out today" />
      </View>
      <Text v="caption" tone="secondary" style={{ marginTop: space[1] }}>
        The full bar is the person’s daily target.
      </Text>
      {groups.map((g) => {
        const out = g.all.filter((r) => r.away)
        return (
          <View key={g.dept}>
            <SectionHeader label={g.dept} />
            <Card style={{ gap: space[4] }}>
              {g.inn.length ? (
                g.inn.map((r) => (
                  <View key={r.id} style={{ gap: space[2] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[3] }}>
                      <Text v="callout" style={{ flex: 1, color: c.accent, fontWeight: '500' }} numberOfLines={1}>
                        {r.name}
                      </Text>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text v="callout" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                          {loadText(r.load, r.target)}
                        </Text>
                        <Text v="caption" tone="secondary">
                          {personRoom(r)}
                        </Text>
                      </View>
                    </View>
                    <Bar carried={r.carried} given={r.given} target={r.target} carry={carry} />
                  </View>
                ))
              ) : (
                <Text v="footnote" tone="secondary">
                  Nobody in this department is in today.
                </Text>
              )}
              {out.length ? (
                <Text v="footnote" tone="secondary">
                  {`Not in: ${out.map((r) => `${r.name} (${r.away})`).join(', ')}`}
                </Text>
              ) : null}
            </Card>
          </View>
        )
      })}
    </View>
  )
}

function Bar({ carried, given, target, carry }: { carried: number; given: number; target: number; carry: string }) {
  const { c } = useTheme()
  const full = Math.max(target, carried + given, 1)
  const a = Math.min(100, (carried / full) * 100)
  const b = Math.min(100 - a, (given / full) * 100)
  return (
    <View style={{ height: 10, borderRadius: radius.dot, backgroundColor: c.meter.track, flexDirection: 'row', overflow: 'hidden', borderWidth: 1, borderColor: c.border }}>
      {a > 0 ? <View style={{ width: `${a}%`, backgroundColor: carry }} /> : null}
      {b > 0 ? <View style={{ width: `${b}%`, backgroundColor: c.accent, borderLeftWidth: a > 0 ? 2 : 0, borderColor: c.surface }} /> : null}
    </View>
  )
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <Text v="caption" tone="secondary">
        {label}
      </Text>
    </View>
  )
}

export function TabRow<T extends string>({ tabs, value, onChange }: { tabs: [T, string, number?, IconName?][]; value: T; onChange: (t: T) => void }) {
  const { c, shadow, dark } = useTheme()
  const still = useReducedMotion()
  const [spots, setSpots] = useState<Record<string, { x: number; w: number }>>({})
  const spot = spots[value]
  const x = useSharedValue(spot?.x ?? 0)
  const w = useSharedValue(spot?.w ?? 0)
  const [seen, setSeen] = useState<{ x: number; w: number } | null>(null)
  if (spot && (seen?.x !== spot.x || seen?.w !== spot.w)) {
    const first = !seen
    setSeen(spot)
    const go = (v: number) => (first || still ? v : withSpring(v, { damping: 26, stiffness: 300, mass: 0.8 }))
    x.set(go(spot.x))
    w.set(go(spot.w))
  }
  const thumb = useAnimatedStyle(() => ({ width: w.get(), transform: [{ translateX: x.get() }] }))
  return (
    <View style={{ backgroundColor: dark ? c.surface : c.surfaceMuted, borderRadius: radius.pill, padding: 4 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist" contentContainerStyle={{ gap: 2 }}>
        {spot ? <Reanimated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, height: 38, borderRadius: radius.pill, backgroundColor: dark ? c.surfaceMuted : c.surface }, shadow.card, thumb]} /> : null}
        {tabs.map(([k, label, n, icon]) => {
          const on = k === value
          return (
            <Pressable
              key={k}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onLayout={(e) => {
                const { x: px, width } = e.nativeEvent.layout
                setSpots((m) => (m[k]?.x === px && m[k]?.w === width ? m : { ...m, [k]: { x: px, w: width } }))
              }}
              onPress={() => {
                if (on) return
                feel('pick')
                onChange(k)
              }}
              style={[{ height: 38, paddingHorizontal: 14, borderRadius: radius.pill, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: on && !spot ? (dark ? c.surfaceMuted : c.surface) : 'transparent' }, on && !spot ? shadow.card : null]}
            >
              {icon ? <Icon name={icon} size={15} color={on ? c.accent : c.textSecondary} /> : null}
              <Text v="footnote" tone={on ? undefined : 'secondary'} style={{ fontWeight: on ? '600' : '500' }}>
                {label}
              </Text>
              {n ? (
                <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: on ? c.accent : c.borderStrong, alignItems: 'center', justifyContent: 'center' }}>
                  <Text v="caption" style={{ fontSize: 11, lineHeight: 14, fontWeight: '700', color: c.surface }}>
                    {n}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          )
        })}
      </ScrollView>
    </View>
  )
}
