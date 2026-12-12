import * as Haptics from 'expo-haptics'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native'
import { useGiveOut, useGiveOutPreview, useGiven, useWaiting } from '@/data/hooks'
import type { GiveOut, GiveOutStage, Given, GivenRow, Order, PlacementStep } from '@/data/types'
import { space, useTheme } from '@/theme'
import { useSession } from '@/auth/session'
import { AssignSheet, stageName, type AssignTarget } from '@/ui/assign'
import { FlowChart } from '@/ui/flow'
import { FlowFull } from '@/ui/flowfull'
import { clock, due } from '@/ui/format'
import { Banner, Button, Card, EmptyState, Failed, FilterChip, Icon, Loading, Pill, SearchBar, SectionHeader, Sheet, Text } from '@/ui/kit'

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

export function GiveOutTab({ onDone }: { onDone: (text: string) => void }) {
  const { c } = useTheme()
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
    void Haptics.selectionAsync()
    setPicked((was) => {
      const next = new Set(was)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }
  const ids = live.length ? live : rows.map((o) => o.order_id)
  return (
    <View style={{ marginTop: space[4], gap: space[3] }}>
      <Text v="footnote" tone="secondary">
        {`Pick the orders to give out, or give out all ${rows.length}. Rush goes first, then the earliest due.${total > rows.length ? ` Showing the first ${rows.length} of ${total}.` : ''}`}
      </Text>
      <Card flush>
        <Pressable onPress={() => setPicked(all ? new Set() : new Set(rows.map((o) => o.order_id)))} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: 1, borderColor: c.border }}>
          <Check on={all} />
          <Text v="footnote" style={{ fontWeight: '600', flex: 1 }}>{`Waiting to be given out · ${total}`}</Text>
          <Text v="footnote" tone="secondary">
            {all ? 'Clear' : 'Select all'}
          </Text>
        </Pressable>
        {rows.map((o, i) => {
          const d = due(o)
          return (
            <Pressable
              key={o.order_id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: picked.has(o.order_id) }}
              accessibilityLabel={`Pick ${o.number}`}
              onPress={() => pick(o.order_id)}
              style={({ pressed }) => ({ flexDirection: 'row', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderColor: c.border, backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}
            >
              <View style={{ paddingTop: 2 }}>
                <Check on={picked.has(o.order_id)} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                  <Text v="callout" style={{ fontWeight: '600', flex: 1 }} numberOfLines={1}>
                    {o.number}
                  </Text>
                  <TierPill tier={o.tier} />
                </View>
                <Text v="footnote" tone="secondary" numberOfLines={1}>{`${o.client_name} · ${o.product_name}`}</Text>
                <Text v="caption" tone="muted" numberOfLines={1}>
                  {o.address}
                </Text>
                <Text v="caption" tone={d.tone === 'danger' ? 'danger' : d.tone === 'warning' ? 'warning' : 'secondary'} style={{ fontWeight: '500' }}>{`${d.text} · came in ${clock(o.received_at)}`}</Text>
              </View>
            </Pressable>
          )
        })}
      </Card>
      <Button label={live.length ? `Give out ${live.length} picked` : `Give out all ${rows.length}`} icon="git-branch-outline" size="lg" onPress={() => setAsking(ids)} />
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
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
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

const SHOWS: [Show, string][] = [
  ['all', 'All'],
  ['rush', 'Rush'],
  ['over', 'Over target'],
  ['given', 'Given out today'],
]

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
  const depts = [...new Map(rows.map((r) => [r.department_id, { id: r.department_id, name: r.department_name, order: r.department_order }])).values()].sort((a, b) => a.order - b.order)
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
    flow: rows.map((r) => ({ client: r.client_name, dept: r.department_name, deptOrder: r.department_order, personId: r.person_id, person: r.person_name })),
  }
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
  const toggle = (k: string) =>
    setOpen((was) => {
      const next = new Set(was)
      if (!next.delete(k)) next.add(k)
      return next
    })
  return (
    <View style={{ marginTop: space[4], gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <DayButton icon="chevron-back" label="Day before" onPress={() => setDay(shiftDay(day, -1))} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text v="headline">{dayLabel(day, today)}</Text>
          <Text v="caption" tone="secondary">
            Who was given what
          </Text>
        </View>
        <DayButton icon="chevron-forward" label="Day after" disabled={day >= today} onPress={() => setDay(shiftDay(day, 1))} />
      </View>
      {moved ? <Banner tone="success" icon="checkmark-circle-outline" text={moved} onPress={() => setMoved(null)} /> : null}
      <SearchBar value={q} onChange={setQ} placeholder="Find a person, order or client" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -space[5] }} contentContainerStyle={{ gap: space[2], paddingHorizontal: space[5], paddingVertical: 2 }}>
        {SHOWS.map(([k, label]) => (
          <FilterChip key={k} label={k === 'given' && day !== today ? 'Given out that day' : label} count={k === 'all' || !t ? undefined : t.counts[k]} on={show === k} onPress={() => setShow(k)} />
        ))}
      </ScrollView>
      {given.isPending ? (
        <Loading />
      ) : given.error ? (
        <Failed error={given.error} onRetry={() => void given.refetch()} />
      ) : !data?.rows.length ? (
        <EmptyState icon="calendar-clear-outline" title={`Nothing is planned for ${dayLabel(day, today).toLowerCase() === 'today' ? 'today' : dayLabel(day, today)}`} text="Pick another day, or check To give out for orders still waiting." action={toGive ? 'Open To give out' : undefined} onAction={() => onTab('give')} />
      ) : !t?.any ? (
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
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text v="footnote" tone="secondary" style={{ flex: 1 }}>
              {t.summary}
            </Text>
            {filtered ? null : (
              <Pressable hitSlop={8} onPress={() => setOpen(allOpen ? new Set() : new Set(keys))}>
                <Text v="footnote" style={{ fontWeight: '600', color: c.accent }}>
                  {allOpen ? 'Close all' : 'Open all'}
                </Text>
              </Pressable>
            )}
          </View>
          <Card style={{ gap: space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
              <Text v="footnote" style={{ fontWeight: '600', flex: 1 }}>
                Clients to departments to people
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Enlarge the chart" hitSlop={8} onPress={() => setBig(true)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, height: 32, paddingHorizontal: space[3], borderRadius: 16, backgroundColor: pressed ? c.surfacePressed : c.surfaceMuted })}>
                <Icon name="expand-outline" size={15} color={c.text} />
                <Text v="caption" style={{ fontWeight: '600' }}>
                  Enlarge
                </Text>
              </Pressable>
            </View>
            <Pressable accessibilityLabel="Open the chart full screen" onPress={() => setBig(true)}>
              <FlowChart rows={t.flow} />
            </Pressable>
            <FlowFull open={big} rows={t.flow} title={`Who was given what, ${dayLabel(day, today).toLowerCase() === 'today' ? 'today' : dayLabel(day, today)}`} onClose={() => setBig(false)} />
          </Card>
          {t.tree.map((d) => (
            <View key={d.id}>
              <SectionHeader label={d.name} count={d.count} />
              <Card flush>
                {d.people.map((p, i) => {
                  const k = `${d.id}:${p.id}`
                  const on = filtered || open.has(k)
                  const target = p.person?.target ?? null
                  const load = p.person?.load ?? 0
                  const over = !!target && load > target
                  return (
                    <View key={k} style={{ borderBottomWidth: i === d.people.length - 1 ? 0 : 1, borderColor: c.border }}>
                      <Pressable onPress={() => toggle(k)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space[3], paddingHorizontal: space[4], paddingVertical: space[3], backgroundColor: pressed ? c.surfaceMuted : 'transparent' })}>
                        <Icon name={on ? 'chevron-down' : 'chevron-forward'} size={16} color={c.textMuted} />
                        <View style={{ flex: 1 }}>
                          <Text v="callout" style={{ fontWeight: '600' }} numberOfLines={1}>
                            {p.name}
                          </Text>
                          <Text v="caption" tone="secondary">
                            {[p.person?.level_name, plural(p.rows.length, 'stage')].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <Pill label={target ? `${load} of ${target}` : String(load)} tone={over ? 'danger' : target && load >= target ? 'warning' : 'success'} />
                      </Pressable>
                      {on ? (
                        <View style={{ paddingLeft: space[4] + 16 + space[3], paddingRight: space[4], paddingBottom: space[3], gap: space[3] }}>
                          {p.rows.map((r) => {
                            const wk = `${r.order_id}-${r.stage}`
                            return (
                              <View key={wk} style={{ gap: 3, borderLeftWidth: 2, borderColor: r.tier === 'rush' ? c.danger : c.border, paddingLeft: space[3] }}>
                                <Pressable onPress={() => router.push(`/orders/${r.order_id}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
                                  <Text v="footnote" style={{ fontWeight: '700', color: c.accent, flex: 1 }} numberOfLines={1}>{`${r.number} · ${r.client_name}`}</Text>
                                  {r.tier !== 'standard' ? <TierPill tier={r.tier} /> : null}
                                </Pressable>
                                <Text v="caption" tone="secondary">{`${r.product_name} · ${howPlaced(r)} ${clock(r.placed_at)}`}</Text>
                                {lead ? (
                                  <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={`Give ${r.number} ${stageName(r.stage)} to someone else`}
                                    hitSlop={6}
                                    onPress={() => setTarget({ orderId: r.order_id, stage: r.stage, number: r.number, holderId: undefined, holderName: r.person_name })}
                                    style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, height: 30, paddingHorizontal: space[3], borderRadius: 15, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}
                                  >
                                    <Icon name="swap-horizontal" size={14} color={c.text} />
                                    <Text v="caption" style={{ fontWeight: '600' }}>
                                      Give to someone else
                                    </Text>
                                  </Pressable>
                                ) : null}
                                {r.reason ? (
                                  <Text v="caption" tone="secondary">
                                    {r.reason}
                                  </Text>
                                ) : null}
                                {r.trace.length ? (
                                  <Pressable hitSlop={6} onPress={() => setWhy(why === wk ? null : wk)}>
                                    <Text v="caption" style={{ fontWeight: '600', color: c.accent }}>
                                      {why === wk ? 'Hide why' : 'Why this person'}
                                    </Text>
                                  </Pressable>
                                ) : null}
                                {why === wk
                                  ? r.trace.map((s, n) => (
                                      <Text key={n} v="caption" tone="secondary">{`${n + 1}. ${stepText(s, r.department_name, r.product_name)}`}</Text>
                                    ))
                                  : null}
                              </View>
                            )
                          })}
                        </View>
                      ) : null}
                    </View>
                  )
                })}
              </Card>
            </View>
          ))}
          {nobody && day === today ? (
            <Pressable onPress={() => onTab('place')} style={{ marginTop: space[3] }}>
              <Banner tone="warning" icon="alert-circle-outline" text={`${nobody === 1 ? '1 order can start with nobody on it' : `${nobody} orders can start with nobody on them`}. Open Nobody on it.`} onPress={() => onTab('place')} />
            </Pressable>
          ) : null}
        </>
      )}
      <AssignSheet target={target} onClose={() => setTarget(null)} onDone={(name) => setMoved(`${target?.number ?? 'Order'} ${target ? stageName(target.stage) : ''} given to ${name}.`)} />
    </View>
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
