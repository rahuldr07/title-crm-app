import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { View } from 'react-native'
import { canApprove } from '@/auth/access'
import { useSession } from '@/auth/session'
import { useApprovals, useDecide } from '@/data/hooks'
import type { Approval } from '@/data/types'
import { layout, radius, space, useTheme } from '@/theme'
import { ago, clock, day, hm, num } from '@/ui/format'
import { Avatar, Banner, Button, Card, EmptyState, Failed, Field, FilterChip, Loading, Pill, Screen, Sheet, Text } from '@/ui/kit'

type Filter = 'all' | 'leave' | 'attendance'

const sameDay = (a: string, b: string) => a === b

function describe(a: Approval): { kind: string; what: string; when: string; reason: string; flag?: string } {
  if (a.kind === 'leave') {
    const l = a.item
    const span = sameDay(l.starts_on, l.ends_on) ? day(`${l.starts_on}T12:00:00`) : `${day(`${l.starts_on}T12:00:00`)} to ${day(`${l.ends_on}T12:00:00`)}`
    return { kind: 'Leave', what: `${l.type_name}, ${num(l.days)} ${Number(l.days) === 1 ? 'day' : 'days'}${l.half_day ? ` (${l.half_day} half)` : ''}`, when: span, reason: l.reason, flag: l.short_notice ? 'Short notice' : l.unpaid_days && Number(l.unpaid_days) > 0 ? `${num(l.unpaid_days)} unpaid` : undefined }
  }
  if (a.kind === 'correction') {
    const k = a.item
    const what = k.kind === 'missed_out' ? `Forgot to punch out${k.claimed_out_at ? `, says ${clock(k.claimed_out_at)}` : ''}` : k.kind === 'missed_in' ? `Forgot to punch in${k.claimed_in_at ? `, says ${clock(k.claimed_in_at)}` : ''}` : `No punches${k.claimed_in_at ? `, says ${clock(k.claimed_in_at)} – ${clock(k.claimed_out_at)}` : ''}`
    return { kind: 'Punch fix', what, when: day(`${k.work_on}T12:00:00`), reason: k.reason }
  }
  const o = a.item
  return { kind: 'Overtime', what: `${hm(o.minutes)} overtime${o.computed_minutes !== o.minutes ? ` (punches show ${hm(o.computed_minutes)})` : ''}`, when: day(`${o.work_on}T12:00:00`), reason: o.reason, flag: o.computed_minutes < o.minutes ? 'More than punched' : undefined }
}

export default function Approvals() {
  const { has } = useSession()
  const can = canApprove(has)
  const q = useApprovals(can)
  const decide = useDecide()
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<{ a: Approval; yes: boolean } | null>(null)
  const [note, setNote] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const leave = q.items.filter((a) => a.kind === 'leave')
  const att = q.items.filter((a) => a.kind !== 'leave')
  const shown = filter === 'leave' ? leave : filter === 'attendance' ? att : q.items
  const submit = () => {
    if (!open) return
    const d = describe(open.a)
    decide.mutate(
      { approval: open.a, yes: open.yes, note: note.trim() || null },
      {
        onSuccess: () => {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          setDone(`${open.yes ? 'Approved' : 'Declined'} ${open.a.item.full_name.split(' ')[0]}'s ${d.kind.toLowerCase()}.`)
          setOpen(null)
          setNote('')
        },
      },
    )
  }
  return (
    <Screen title="Approvals" icon="checkmark-done-outline" status={q.items.length ? `${q.items.length} waiting for you` : undefined} subtitle={q.pending ? undefined : 'All caught up'} refreshing={q.refreshing} onRefresh={q.refetch}>
      {done ? <Banner tone="success" icon="checkmark-circle-outline" text={done} onPress={() => setDone(null)} /> : null}
      <View style={{ flexDirection: 'row', gap: space[2], marginTop: done ? space[3] : 0, marginBottom: space[4] }}>
        <FilterChip label="All" count={q.items.length} on={filter === 'all'} onPress={() => setFilter('all')} />
        {can.leave ? <FilterChip label="Leave" count={leave.length} on={filter === 'leave'} onPress={() => setFilter('leave')} /> : null}
        {can.attendance ? <FilterChip label="Attendance" count={att.length} on={filter === 'attendance'} onPress={() => setFilter('attendance')} /> : null}
      </View>
      {q.pending ? (
        <Loading />
      ) : q.error ? (
        <Failed error={q.error} onRetry={q.refetch} />
      ) : !shown.length ? (
        <EmptyState icon="checkmark-done-outline" title="Nothing waiting" text="New leave, punch fixes and overtime claims show up here." />
      ) : (
        <View style={{ gap: layout.cardGap }}>
          {shown.map((a) => (
            <ApprovalCard key={`${a.kind}-${a.item.id}`} a={a} onDecide={(yes) => (setNote(''), setOpen({ a, yes }))} />
          ))}
        </View>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? `${open.yes ? 'Approve' : 'Decline'} ${open.a.item.full_name.split(' ')[0]}'s ${describe(open.a).kind.toLowerCase()}?` : ''} subtitle={open ? `${describe(open.a).what} · ${describe(open.a).when}` : undefined}>
        <Field label={open?.yes ? 'Note (optional)' : 'Reason (optional)'} value={note} onChange={setNote} />
        {decide.error ? <Banner tone="danger" icon="alert-circle-outline" text={decide.error.message} /> : null}
        <Button label={open?.yes ? 'Approve' : 'Decline'} variant={open?.yes ? 'primary' : 'danger'} busy={decide.isPending} onPress={submit} />
        <Button label="Cancel" variant="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </Screen>
  )
}

function ApprovalCard({ a, onDecide }: { a: Approval; onDecide: (yes: boolean) => void }) {
  const { c } = useTheme()
  const d = describe(a)
  const mine = a.item.can_decide
  return (
    <Card style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <Avatar name={a.item.full_name} size={40} />
        <View style={{ flex: 1 }}>
          <Text v="body" style={{ fontWeight: '500' }}>
            {a.item.full_name}
          </Text>
          <Text v="footnote" tone="muted">
            {d.kind} · asked {ago(a.item.created_at)}
          </Text>
        </View>
      </View>
      <View style={{ gap: 2 }}>
        <Text v="headline">{d.what}</Text>
        <Text v="subhead" tone="secondary">
          {d.when}
        </Text>
      </View>
      {d.reason ? (
        <View style={{ backgroundColor: c.surfaceMuted, borderRadius: radius.card, paddingHorizontal: space[3], paddingVertical: space[2] }}>
          <Text v="subhead" tone="secondary">
            {d.reason}
          </Text>
        </View>
      ) : null}
      {d.flag ? <Pill label={d.flag} tone="warning" /> : null}
      {mine ? (
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button label="Decline" variant="secondary" size="md" onPress={() => onDecide(false)} style={{ flex: 1 }} />
          <Button label="Approve" size="md" onPress={() => onDecide(true)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Text v="footnote" tone="muted">
          Someone else decides this one.
        </Text>
      )}
    </Card>
  )
}
