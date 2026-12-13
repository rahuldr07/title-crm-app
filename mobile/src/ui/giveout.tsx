import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import Reanimated, { FadeIn, LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated'
import { useGiveOut, useGiveOutPreview, useGiven, useWaiting } from '@/data/hooks'
import type { GiveOut, GiveOutStage, Given, GivenRow, Order, PlacementStep } from '@/data/types'
import { radius, space, toneOfStatus, useTheme } from '@/theme'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSession } from '@/auth/session'
import { AssignSheet, stageName, type AssignTarget } from '@/ui/assign'
import { FlowPair } from '@/ui/flow'
import { FlowFull } from '@/ui/flowfull'
import { clock, due } from '@/ui/format'
import { Avatar, Banner, Button, Card, EmptyState, Failed, Icon, Loading, Meter, Pill, SearchBar, Linger, Sheet, TAB_CLEARANCE, Text, Press } from '@/ui/kit'
import { feel } from '@/ui/haptics'

const orders = (n: number) => `${n} ${n === 1 ? 'order' : 'orders'}`
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

function TierPill({ tier }: { tier: Order['tier'] }) {
  if (tier === 'rush') return <Pill label="Rush" tone="danger" dot />
  if (tier === 'priority') return <Pill label="Priority" tone="warning" dot />
  return <Pill label="Standard" tone="neutral" />
}

const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`

function stepText(step: PlacementStep, dept: string, product: string) {
  const left = `${step.left} left`
  if (step.rule === 'department') return `Works in ${dept}: ${people(step.left)}`
  if (step.rule === 'product') return `Level covers ${product}: ${left}`
  if (step.rule === 'availability') return `Available on the day: ${left}`
  if (step.rule === 'target') return `Under their daily target: ${left}`
  if (step.rule === 'self_review') return `Did not work the stage being checked: ${left}`
  if (step.rule === 'emptiest') return `Picked: ${step.note.replace(/^Most room: (.+?)(?: before this)?$/, 'most room, $1')}`
  if (step.rule.startsWith('rule:')) return `Rule “${step.rule.slice(5)}”: ${left}`
  return step.note
}

function Check({ on }: { on: boolean }) {
  const { c } = useTheme()
  return <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? c.accent : c.borderStrong} />
}

function TierCount({ label, n, tone }: { label: string; n: number; tone: 'danger' | 'warning' | 'neutral' }) {
  const { c } = useTheme()
  const dot = tone === 'danger' ? c.danger : tone === 'warning' ? c.warning : c.borderStrong
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: n ? 1 : 0.45 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
      <Text v="footnote" tone="secondary">
        {label}
      </Text>
      <Text v="footnote" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
        {n}
      </Text>
    </View>
  )
}

export function GiveOutTab({ onDone }: { onDone: (text: string) => void }) {
  const { c, shadow } = useTheme()
  const insets = useSafeAreaInsets()
  const waiting = useWaiting()
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  const [asking, setAsking] = useState<string[] | null>(null)
  if (waiting.isPending) return <Loading />
  if (waiting.error) return <Failed error={waiting.error} onRetry={() => void waiting.refetch()} />
  const { orders: rows, total } = waiting.data
  if (!rows.length) return <EmptyState icon="checkmark-done-outline" title="Nothing is waiting to be given out" text="Orders made from mail wait here until a lead gives them out." />
  const live = rows.filter((o) => picked.has(o.order_id)).map((o) => o.order_id)
  const all = live.length === rows.length
  const pick = (id: string) => {
    feel('pick')
    setPicked((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const ids = live.length ? live : rows.map((o) => o.order_id)
  const tier = (t: Order['tier']) => rows.filter((o) => o.tier === t).length
  const next = [...rows].sort((a, b) => a.due_at.localeCompare(b.due_at))[0]
  const nd = next ? due(next) : null
  return (
    <View style={{ flex: 1, marginTop: space[3] }}>
      <ScrollView style={{ marginHorizontal: -space[5] }} contentContainerStyle={{ paddingHorizontal: space[5], paddingBottom: insets.bottom + TAB_CLEARANCE + 84, gap: space[3] }} showsVerticalScrollIndicator={false}>
        <Card style={{ gap: space[3] }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space[3] }}>
            <View style={{ flex: 1 }}>
              <Text v="figure" style={{ fontVariant: ['tabular-nums'] }}>
                {total}
              </Text>
              <Text v="footnote" tone="secondary">
                {total === 1 ? 'order waiting to be given out' : 'orders waiting to be given out'}
              </Text>
            </View>
            {nd ? (
              <View style={{ alignItems: 'flex-end' }}>
                <Text v="caption" tone="muted">
                  First due
                </Text>
                <Text v="callout" tone={nd.tone === 'danger' ? 'danger' : nd.tone === 'warning' ? 'warning' : undefined} style={{ fontWeight: '600' }}>
                  {nd.text}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={{ height: 1, backgroundColor: c.border }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <TierCount label="Rush" n={tier('rush')} tone="danger" />
            <TierCount label="Priority" n={tier('priority')} tone="warning" />
            <TierCount label="Standard" n={tier('standard')} tone="neutral" />
          </View>
        </Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: space[2] }}>
          <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
            Rush goes first, then the earliest due.
          </Text>
          <Pressable hitSlop={8} onPress={() => setPicked(all ? new Set() : new Set(rows.map((o) => o.order_id)))}>
            <Text v="footnote" style={{ fontWeight: '600', color: c.accent }}>
              {all ? 'Clear all' : 'Select all'}
            </Text>
          </Pressable>
        </View>
        {rows.map((o) => {
          const d = due(o)
          const on = picked.has(o.order_id)
          const stripe = o.tier === 'rush' ? c.danger : o.tier === 'priority' ? c.warning : c.border
          return (
            <Press
              key={o.order_id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`Pick ${o.number}`}
              onPress={() => pick(o.order_id)}
              scaleTo={0.985} style={[{ flexDirection: 'row', borderRadius: radius.card, overflow: 'hidden', backgroundColor: c.surface, borderWidth: 1.5, borderColor: on ? c.accent : 'transparent' }, shadow.card]}
            >
              <View style={{ width: 4, backgroundColor: stripe }} />
              <View style={{ flex: 1, padding: space[4], gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                  <Text v="headline" style={{ flex: 1, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
                    {o.number}
                  </Text>
                  {o.tier !== 'standard' ? <TierPill tier={o.tier} /> : null}
                  <Check on={on} />
                </View>
                <Text v="subhead" tone="secondary" numberOfLines={1}>{`${o.client_name} · ${o.product_name}`}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="location-outline" size={13} color={c.textMuted} />
                  <Text v="footnote" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                    {o.address}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] }}>
                  <Pill label={d.text} tone={d.tone === 'muted' ? 'neutral' : d.tone} dot />
                  <Text v="caption" tone="muted">{`Came in ${clock(o.received_at)}`}</Text>
                </View>
              </View>
            </Press>
          )
        })}
        {total > rows.length ? (
          <Text v="footnote" tone="muted" style={{ textAlign: 'center' }}>{`Showing the first ${rows.length} of ${total}.`}</Text>
        ) : null}
      </ScrollView>
      <View style={[{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + TAB_CLEARANCE - space[5], flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[2], paddingLeft: space[4], borderRadius: radius.pill, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }, shadow.card]}>
        <View style={{ flex: 1 }}>
          <Text v="footnote" style={{ fontWeight: '600' }}>
            {live.length ? `${live.length} picked` : `All ${rows.length}`}
          </Text>
          <Text v="caption" tone="muted">
            You see who gets what first
          </Text>
        </View>
        <Button label={live.length ? `Give out ${live.length}` : 'Give out all'} icon="paper-plane-outline" onPress={() => setAsking(ids)} />
      </View>
      <Linger>
        {asking ? (
        <GiveOutSheet
          ids={asking}
          onClose={() => setAsking(null)}
          onDone={(text) => {
            setAsking(null)
            setPicked(new Set())
            onDone(text)
          }}
        />
      ) : null}
      </Linger>
    </View>
  )
}

type Person = { id: string; name: string; level: string | null; load: number; target: number | null; adds: number }

function groupPreview(data: GiveOut) {
  const depts = new Map<string, Map<string, { person: Person; items: { o: GiveOut['orders'][number]; s: GiveOutStage }[] }>>()
  const left: { o: GiveOut['orders'][number]; s: GiveOutStage }[] = []
  for (const o of data.orders)
    for (const s of o.stages) {
      if (!s.person_id) {
        left.push({ o, s })
        continue
      }
      const dept = s.department_name ?? stageName(s.stage)
      const byPerson = depts.get(dept) ?? new Map()
      const was = byPerson.get(s.person_id)
      const person: Person = { id: s.person_id, name: s.person_name ?? 'Someone', level: s.level_name, load: Math.max(s.load ?? 0, was?.person.load ?? 0), target: s.target, adds: (was?.person.adds ?? 0) + 1 }
      byPerson.set(s.person_id, { person, items: [...(was?.items ?? []), { o, s }] })
      depts.set(dept, byPerson)
    }
  return { depts: [...depts].map(([dept, m]) => ({ dept, people: [...m.values()] })), left }
}

function GiveOutSheet({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: (text: string) => void }) {
  const { c } = useTheme()
  const { height } = useWindowDimensions()
  const preview = useGiveOutPreview(ids)
  const give = useGiveOut()
  const [error, setError] = useState<string | null>(null)
  const asked = preview.data?.orders.map((o) => o.order_id) ?? []
  const commit = () => {
    setError(null)
    give.mutate(asked, {
      onSuccess: (out) => {
        feel('done')
        const st = out.orders.flatMap((o) => o.stages)
        const placed = st.filter((s) => s.person_id).length
        onDone(
          [`${orders(out.orders.length)} given out.`, `${plural(placed, 'stage')} placed.`, st.length > placed ? `${st.length - placed} went to Nobody on it.` : '', out.skipped.length ? `Left out, no longer waiting: ${out.skipped.join(', ')}.` : '']
            .filter(Boolean)
            .join(' '),
        )
      },
      onError: (e) => setError(e.message),
    })
  }
  const plan = preview.data ? groupPreview(preview.data) : null
  return (
    <Sheet open onClose={onClose} title={`Give out ${orders(ids.length)}?`} subtitle="Rush first, then priority, then standard. Nobody goes past their daily target.">
      <ScrollView style={{ maxHeight: height * 0.55 }} contentContainerStyle={{ gap: space[3] }}>
        {preview.isPending ? (
          <Loading />
        ) : preview.error ? (
          <Failed error={preview.error} onRetry={() => void preview.refetch()} />
        ) : plan ? (
          <>
            {preview.data?.skipped.length ? <Banner tone="info" icon="information-circle-outline" text={`Already given out or closed, so left out: ${preview.data.skipped.join(', ')}.`} /> : null}
            {plan.left.length ? (
              <Card tinted style={{ gap: space[2] }}>
                <Text v="footnote" style={{ fontWeight: '700', color: c.dangerText }}>{`Nobody can take these (${plan.left.length})`}</Text>
                {plan.left.map(({ o, s }) => (
                  <View key={`${o.order_id}-${s.stage}`} style={{ gap: 2 }}>
                    <Text v="footnote" style={{ fontWeight: '600' }}>{`${o.number} · ${stageName(s.stage)} · ${o.client_name}`}</Text>
                    {s.reason ? (
                      <Text v="caption" tone="secondary">
                        {s.reason}
                      </Text>
                    ) : null}
                    {s.advice ? (
                      <Text v="caption" tone="secondary">
                        {s.advice}
                      </Text>
                    ) : null}
                  </View>
                ))}
              </Card>
            ) : null}
            {plan.depts.map((d) => (
              <View key={d.dept} style={{ gap: space[2] }}>
                <Text v="label" tone="secondary">
                  {d.dept}
                </Text>
                {d.people.map(({ person, items }) => (
                  <Card key={person.id} style={{ gap: space[2] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                      <Text v="callout" style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                        {person.name}
                      </Text>
                      <Pill label={`+${person.adds}`} tone="info" />
                      <Text v="footnote" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                        {person.target ? `${person.load} of ${person.target}` : String(person.load)}
                      </Text>
                    </View>
                    {items.map(({ o, s }) => (
                      <View key={`${o.order_id}-${s.stage}`} style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
                        <View style={{ flex: 1 }}>
                          <Text v="footnote" style={{ fontWeight: '500' }} numberOfLines={1}>{`${o.number} · ${o.client_name}`}</Text>
                          <Text v="caption" tone="secondary" numberOfLines={1}>{`Checkpoint ${clock(s.checkpoint_at)}`}</Text>
                        </View>
                        <TierPill tier={o.tier} />
                      </View>
                    ))}
                  </Card>
                ))}
              </View>
            ))}
            {!plan.depts.length && !plan.left.length ? (
              <Text v="footnote" tone="secondary">
                Nothing here is waiting any more.
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <Text v="caption" tone="muted">
        Nothing is saved until you press Give out.
      </Text>
      {error ? <Banner tone="danger" icon="alert-circle-outline" text={error} /> : null}
      <View style={{ flexDirection: 'row', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <Button label="Cancel" variant="secondary" size="lg" onPress={onClose} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button label={`Give out ${orders(asked.length)}`} size="lg" busy={give.isPending} disabled={!asked.length || preview.isPending} onPress={commit} />
        </View>
      </View>
    </Sheet>
  )
}

type Show = 'all' | 'rush' | 'over' | 'given'


function howPlaced(r: GivenRow) {
  if (r.source === 'given_out') return r.placed_by_name ? `Given out by ${r.placed_by_name}` : 'Given out'
  if (r.source === 'auto') return 'Automatic'
  if (r.source === 'manual') return r.placed_by_name ? `By hand, ${r.placed_by_name}` : 'By hand'
  if (r.source === 'replaced') return 'Replaced'
  return 'Placed'
}

const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const shiftDay = (day: string, by: number) => {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + by)
  return dayKey(d)
}

const dayLabel = (day: string, today: string) => (day === today ? 'Today' : day === shiftDay(today, -1) ? 'Yesterday' : new Date(`${day}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }))

function treeOf(data: Given, q: string, show: Show) {
  const people = new Map(data.people.map((p) => [p.person_id, p]))
  const over = (id: string) => {
    const p = people.get(id)
    return !!p?.target && p.load > p.target
  }
  const pass: Record<Show, (r: GivenRow) => boolean> = { all: () => true, rush: (r) => r.tier === 'rush', over: (r) => over(r.person_id), given: (r) => r.source === 'given_out' }
  const find = q.trim().toLowerCase()
  const rows = data.rows.filter((r) => (!find || [r.person_name, r.number, r.client_name].some((t) => t.toLowerCase().includes(find))) && pass[show](r))
  const depts = [...new Map(rows.map((r) => [r.department_id, { id: r.department_id, name: r.department_name, order: r.department_order, tone: toneOfStatus(r.stage) }])).values()].sort((a, b) => a.order - b.order)
  const tree = depts.map((d) => {
    const mine = rows.filter((r) => r.department_id === d.id)
    const ids = [...new Set(mine.map((r) => r.person_id))]
    return { ...d, count: mine.length, people: ids.map((id) => ({ person: people.get(id), id, name: mine.find((r) => r.person_id === id)?.person_name ?? '', rows: mine.filter((r) => r.person_id === id) })) }
  })
  const rush = rows.filter((r) => r.tier === 'rush').length
  return {
    tree,
    counts: { all: data.rows.length, rush: data.rows.filter(pass.rush).length, over: new Set(data.rows.filter(pass.over).map((r) => r.person_id)).size, given: data.rows.filter(pass.given).length } satisfies Record<Show, number>,
    summary: [plural(rows.length, 'stage'), plural(new Set(rows.map((r) => r.person_id)).size, 'person', 'people'), rush ? `${rush} rush` : ''].filter(Boolean).join(' · '),
    any: rows.length > 0,
    flow: rows.map((r) => ({ client: r.client_name, dept: r.department_name, deptOrder: r.department_order, personId: r.person_id, person: r.person_name, tone: toneOfStatus(r.stage) })),
  }
}

function Tile({ label, n, on, tone, onPress }: { label: string; n: number; on: boolean; tone?: 'danger' | 'warning'; onPress: () => void }) {
  const { c, shadow } = useTheme()
  const color = tone === 'danger' ? c.danger : tone === 'warning' ? c.warning : c.text
  return (
    <Press
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label}, ${n}`}
      onPress={() => {
        feel('pick')
        onPress()
      }}
      scaleTo={0.97} style={[{ flex: 1, paddingVertical: space[3], paddingHorizontal: space[2], borderRadius: radius.card, backgroundColor: c.surface, borderWidth: 1.5, borderColor: on ? c.accent : 'transparent', alignItems: 'center', gap: 2 }, shadow.card]}
    >
      <Text v="title" style={{ color: n ? color : c.textMuted, fontVariant: ['tabular-nums'] }}>
        {n}
      </Text>
      <Text v="caption" tone={on ? undefined : 'secondary'} style={{ fontWeight: on ? '600' : '500', textAlign: 'center' }} numberOfLines={1}>
        {label}
      </Text>
    </Press>
  )
}

function LoadMeter({ load, target }: { load: number; target: number | null }) {
  const { c } = useTheme()
  const tone = !target ? c.textMuted : load > target ? c.danger : load >= target ? c.warning : c.success
  return (
    <View style={{ width: 76, alignItems: 'flex-end', gap: 5 }}>
      <Text v="footnote" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
        {target ? `${load}` : String(load)}
        {target ? <Text v="footnote" tone="muted">{` / ${target}`}</Text> : null}
      </Text>
      <View style={{ width: 76 }}>
        <Meter value={load} max={target ?? load} tone={tone} height={5} />
      </View>
    </View>
  )
}

export function GivenTab({ today, nobody, toGive, onTab }: { today: string; nobody: number; toGive: number; onTab: (t: 'place' | 'give') => void }) {
  const { c } = useTheme()
  const [day, setDay] = useState(today)
  const given = useGiven(day)
  const [q, setQ] = useState('')
  const [show, setShow] = useState<Show>('all')
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [why, setWhy] = useState<string | null>(null)
  const [big, setBig] = useState(false)
  const [target, setTarget] = useState<AssignTarget | null>(null)
  const [moved, setMoved] = useState<string | null>(null)
  const lead = useSession().has('assign')
  const data = given.data
  const t = data ? treeOf(data, q, show) : null
  const filtered = !!q.trim() || show !== 'all'
  const keys = t?.tree.flatMap((d) => d.people.map((p) => `${d.id}:${p.id}`)) ?? []
  const allOpen = keys.length > 0 && keys.every((k) => open.has(k))
  const label = dayLabel(day, today)
  const toggle = (k: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(k)) next.add(k)
      return next
    })
  return (
    <View style={{ marginTop: space[3], gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], backgroundColor: c.surface, borderRadius: radius.pill, padding: 4, borderWidth: 1, borderColor: c.border }}>
        <DayButton icon="chevron-back" label="Day before" onPress={() => setDay(shiftDay(day, -1))} />
        <View style={{ flex: 1, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          <Icon name="calendar-outline" size={15} color={c.textSecondary} />
          <Text v="callout" style={{ fontWeight: '600' }}>
            {label}
          </Text>
        </View>
        <DayButton icon="chevron-forward" label="Day after" disabled={day >= today} onPress={() => setDay(shiftDay(day, 1))} />
      </View>
      {moved ? <Banner tone="success" icon="checkmark-circle-outline" text={moved} onPress={() => setMoved(null)} /> : null}
      {given.isPending ? (
        <Loading />
      ) : given.error ? (
        <Failed error={given.error} onRetry={() => void given.refetch()} />
      ) : !data?.rows.length ? (
        <EmptyState icon="calendar-clear-outline" title={`Nothing is planned for ${label === 'Today' ? 'today' : label}`} text="Pick another day, or check To give out for orders still waiting." action={toGive ? 'Open To give out' : undefined} onAction={() => onTab('give')} />
      ) : t ? (
        <>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Tile label="Stages" n={t.counts.all} on={show === 'all'} onPress={() => setShow('all')} />
            <Tile label="Rush" n={t.counts.rush} tone="danger" on={show === 'rush'} onPress={() => setShow(show === 'rush' ? 'all' : 'rush')} />
            <Tile label="Over target" n={t.counts.over} tone="warning" on={show === 'over'} onPress={() => setShow(show === 'over' ? 'all' : 'over')} />
            <Tile label="Given out" n={t.counts.given} on={show === 'given'} onPress={() => setShow(show === 'given' ? 'all' : 'given')} />
          </View>
          <SearchBar value={q} onChange={setQ} placeholder="Find a person, order or client" />
          {!t.any ? (
            <EmptyState
              icon="search-outline"
              title="No one matches"
              text="Try another name, order number or client."
              action="Clear filters"
              onAction={() => {
                setQ('')
                setShow('all')
              }}
            />
          ) : (
            <>
              <Card style={{ gap: space[3] }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                  <View style={{ flex: 1 }}>
                    <Text v="callout" style={{ fontWeight: '600' }}>
                      How the work flowed
                    </Text>
                    <Text v="caption" tone="secondary">
                      {t.summary}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Enlarge the chart" hitSlop={8} onPress={() => setBig(true)} style={({ pressed }) => ({ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surfacePressed : c.surfaceMuted })}>
                    <Icon name="expand-outline" size={17} color={c.text} />
                  </Pressable>
                </View>
                <Pressable accessibilityLabel="Open the chart full screen" onPress={() => setBig(true)}>
                  <FlowPair rows={t.flow} />
                </Pressable>
              </Card>
              <FlowFull open={big} rows={t.flow} title={`Who was given what, ${label === 'Today' ? 'today' : label}`} onClose={() => setBig(false)} />
              {filtered ? null : (
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: -space[2] }}>
                  <Pressable hitSlop={8} onPress={() => setOpen(allOpen ? new Set() : new Set(keys))}>
                    <Text v="footnote" style={{ fontWeight: '600', color: c.accent }}>
                      {allOpen ? 'Close all' : 'Open all'}
                    </Text>
                  </Pressable>
                </View>
              )}
              {t.tree.map((d) => {
                const tone = c.stage[d.tone]
                return (
                  <Reanimated.View key={d.id} layout={glideRows} style={{ gap: space[2] }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: space[2] }}>
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tone.solid }} />
                      <Text v="label" tone="secondary" style={{ flex: 1 }}>
                        {d.name}
                      </Text>
                      <Text v="footnote" tone="muted">
                        {plural(d.count, 'stage')}
                      </Text>
                    </View>
                    <Card flush>
                      {d.people.map((p, i) => {
                        const k = `${d.id}:${p.id}`
                        const on = filtered || open.has(k)
                        return (
                          <Reanimated.View key={k} layout={glideRows} style={{ borderBottomWidth: i === d.people.length - 1 ? 0 : 1, borderColor: c.border }}>
                            <Pressable onPress={() => toggle(k)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], backgroundColor: pressed ? c.surfacePressed : 'transparent' })}>
                              <Avatar name={p.name} size={36} />
                              <View style={{ flex: 1 }}>
                                <Text v="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
                                  {p.name}
                                </Text>
                                <Text v="caption" tone="secondary">
                                  {[p.person?.level_name, plural(p.rows.length, 'stage')].filter(Boolean).join(' · ')}
                                </Text>
                              </View>
                              <LoadMeter load={p.person?.load ?? 0} target={p.person?.target ?? null} />
                              <Turn up={on} size={16} color={c.textMuted} />
                            </Pressable>
                            {on ? (
                              <Reanimated.View entering={showRows}>
                                {p.rows.map((r) => {
                                  const wk = `${r.order_id}-${r.stage}`
                                  return (
                                    <View key={wk} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2], marginLeft: 64, paddingRight: space[3], paddingVertical: space[3], borderTopWidth: 1, borderColor: c.border }}>
                                      <View style={{ flex: 1, gap: 2 }}>
                                        <Pressable onPress={() => router.push(`/orders/${r.order_id}`)} style={{ gap: 2 }}>
                                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                                            <Text v="subhead" style={{ fontWeight: '600', flexShrink: 1 }} numberOfLines={1}>
                                              {r.number}
                                            </Text>
                                            {r.tier !== 'standard' ? (
                                              <Text v="caption" style={{ fontWeight: '600', color: r.tier === 'rush' ? c.danger : c.warning }}>
                                                {r.tier === 'rush' ? 'Rush' : 'Priority'}
                                              </Text>
                                            ) : null}
                                            <Text v="caption" tone="muted" style={{ marginLeft: 'auto' }}>
                                              {clock(r.placed_at)}
                                            </Text>
                                          </View>
                                          <Text v="footnote" tone="secondary" numberOfLines={1}>{`${r.client_name} · ${r.product_name}`}</Text>
                                        </Pressable>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                                          <Text v="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                                            {howPlaced(r)}
                                          </Text>
                                          {r.trace.length || r.reason ? (
                                            <Pressable hitSlop={8} onPress={() => setWhy(why === wk ? null : wk)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                                              <Text v="caption" style={{ fontWeight: '600', color: c.accent }}>
                                                {why === wk ? 'Hide' : 'Why'}
                                              </Text>
                                              <Turn up={why === wk} size={11} color={c.accent} />
                                            </Pressable>
                                          ) : null}
                                        </View>
                                        {why === wk ? (
                                          <Reanimated.View entering={showRows} style={{ gap: 3, marginTop: space[2], padding: space[3], borderRadius: 12, backgroundColor: c.surfaceMuted }}>
                                            {r.reason ? (
                                              <Text v="caption" style={{ fontWeight: '600' }}>
                                                {r.reason}
                                              </Text>
                                            ) : null}
                                            {r.trace.map((st, n) => (
                                              <Text key={n} v="caption" tone="secondary">{`${n + 1}. ${stepText(st, r.department_name, r.product_name)}`}</Text>
                                            ))}
                                          </Reanimated.View>
                                        ) : null}
                                      </View>
                                      {lead ? (
                                        <Pressable
                                          accessibilityRole="button"
                                          accessibilityLabel={`Give ${r.number} ${stageName(r.stage)} to someone else`}
                                          hitSlop={6}
                                          onPress={() => setTarget({ orderId: r.order_id, stage: r.stage, number: r.number, holderId: undefined, holderName: r.person_name })}
                                          style={({ pressed }) => ({ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.surfacePressed : c.surfaceMuted })}
                                        >
                                          <Icon name="swap-horizontal" size={16} color={c.textSecondary} />
                                        </Pressable>
                                      ) : null}
                                    </View>
                                  )
                                })}
                              </Reanimated.View>
                            ) : null}
                          </Reanimated.View>
                        )
                      })}
                    </Card>
                  </Reanimated.View>
                )
              })}
              {nobody && day === today ? <Banner tone="warning" icon="alert-circle-outline" text={`${nobody === 1 ? '1 order can start with nobody on it' : `${nobody} orders can start with nobody on them`}. Open Nobody on it.`} onPress={() => onTab('place')} /> : null}
            </>
          )}
        </>
      ) : null}
      <AssignSheet target={target} onClose={() => setTarget(null)} onDone={(name) => setMoved(`${target?.number ?? 'Order'} ${target ? stageName(target.stage) : ''} given to ${name}.`)} />
    </View>
  )
}

const glideRows = LinearTransition.springify().damping(26).stiffness(260)
const showRows = FadeIn.duration(220)

export function Turn({ up, size, color }: { up: boolean; size: number; color: string }) {
  const still = useReducedMotion()
  const r = useSharedValue(up ? 180 : 0)
  const [seen, setSeen] = useState(up)
  if (seen !== up) {
    setSeen(up)
    r.set(still ? (up ? 180 : 0) : withSpring(up ? 180 : 0, { damping: 20, stiffness: 260 }))
  }
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.get()}deg` }] }))
  return (
    <Reanimated.View style={spin}>
      <Icon name="chevron-down" size={size} color={color} />
    </Reanimated.View>
  )
}

function DayButton({ icon, label, onPress, disabled }: { icon: 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void; disabled?: boolean }) {
  const { c } = useTheme()
  return (
    <Pressable accessibilityLabel={label} disabled={disabled} onPress={onPress} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.surfaceMuted, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.35 : 1 }}>
      <Icon name={icon} size={18} color={c.text} />
    </Pressable>
  )
}
