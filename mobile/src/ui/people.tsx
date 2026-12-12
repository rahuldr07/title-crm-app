import { Pressable, StyleSheet, View } from 'react-native'
import { useDays, useDepartments, useOnLeaveToday, useRoles, useStaff, todayRange } from '@/data/hooks'
import type { Day, Staff } from '@/data/types'
import { space, useTheme, type Palette } from '@/theme'
import { clock, hm } from './format'
import { Avatar, Icon, Text } from './kit'

export type PresenceKey = 'in' | 'late' | 'home' | 'left' | 'leave' | 'absent' | 'notIn' | 'off' | 'missing'

export type Presence = { key: PresenceKey; label: string; detail: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }

export function presenceOf(d: Day | undefined, onLeave: boolean): Presence {
  if (onLeave) return { key: 'leave', label: 'On leave', detail: 'Approved leave', tone: 'info' }
  if (!d || d.status === 'rest' || d.holiday) return { key: 'off', label: 'Off today', detail: d?.holiday ? 'Holiday' : 'Rest day', tone: 'neutral' }
  if (d.status === 'absent') return { key: 'absent', label: 'Absent', detail: 'No punch today', tone: 'danger' }
  if (d.status === 'upcoming' || !d.first_in) return { key: 'notIn', label: 'Not in yet', detail: d.shift_name ?? 'No punch yet', tone: 'neutral' }
  if (d.status === 'missing_punch') return { key: 'missing', label: 'Missing punch', detail: `In at ${clock(d.first_in)}, no punch out`, tone: 'danger' }
  if (d.last_out && d.status === 'present') return { key: 'left', label: `Left at ${clock(d.last_out)}`, detail: `In ${clock(d.first_in)} · worked ${hm(d.worked_minutes)}`, tone: 'neutral' }
  if (d.late_minutes > 0) return { key: 'late', label: `Late by ${d.late_minutes}m`, detail: `In at ${clock(d.first_in)}`, tone: 'warning' }
  if (d.location === 'home') return { key: 'home', label: 'Working from home', detail: `Since ${clock(d.first_in)}`, tone: 'info' }
  return { key: 'in', label: `In since ${clock(d.first_in)}`, detail: d.location === 'office' ? 'At the office' : 'Punched in', tone: 'success' }
}

export function presenceColor(p: Presence, c: Palette): string | undefined {
  if (p.key === 'in' || p.key === 'home') return c.success
  if (p.key === 'late') return c.warning
  if (p.key === 'absent' || p.key === 'missing') return c.danger
  return undefined
}

export function PersonLine({ person, role, presence, right }: { person: Pick<Staff, 'full_name' | 'employment_status'>; role: string; presence?: Presence; right?: string }) {
  const { c } = useTheme()
  const status = right ?? (presence ? presence.label : undefined)
  const tone = presence && !right ? (presence.key === 'late' ? 'warning' : presence.key === 'absent' || presence.key === 'missing' ? 'danger' : 'muted') : 'muted'
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flex: 1 }}>
      <Avatar name={person.full_name} size={40} presence={presence ? presenceColor(presence, c) : undefined} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <Text v="body" style={{ fontWeight: '500', flexShrink: 1 }} numberOfLines={1}>
            {person.full_name}
          </Text>
          {person.employment_status === 'on_notice' ? <Icon name="exit-outline" size={14} color={c.warning} /> : null}
        </View>
        <Text v="footnote" tone="muted" numberOfLines={1}>
          {role}
        </Text>
      </View>
      {status?.trim() ? (
        <Text v="footnote" tone={tone} style={{ fontVariant: ['tabular-nums'], fontWeight: tone === 'muted' ? '400' : '600' }}>
          {status}
        </Text>
      ) : null}
    </View>
  )
}

export type RosterRow = { person: Staff; role: string; departments: string[]; today: Day | undefined; presence: Presence }

export function useRoster() {
  const staff = useStaff()
  const roles = useRoles()
  const deps = useDepartments()
  const days = useDays(todayRange())
  const onLeave = useOnLeaveToday()
  const roleName = new Map((roles.data ?? []).map((r) => [r.id, r.name]))
  const depName = new Map((deps.data ?? []).map((d) => [d.id, d.name]))
  const dayOf = new Map((days.data ?? []).map((d) => [d.staff_member_id, d]))
  const rows: RosterRow[] = (staff.data ?? [])
    .filter((p) => p.employment_status !== 'left')
    .map((p) => {
      const today = dayOf.get(p.id)
      return { person: p, role: (p.role_id && roleName.get(p.role_id)) || 'Staff', departments: p.department_ids.map((d) => depName.get(d) ?? '').filter(Boolean), today, presence: presenceOf(today, onLeave.has(p.id)) }
    })
    .sort((a, b) => a.person.full_name.localeCompare(b.person.full_name))
  return {
    rows,
    departments: deps.data ?? [],
    pending: staff.isPending || days.isPending,
    error: staff.error ?? days.error,
    refreshing: staff.isRefetching || days.isRefetching,
    refetch: () => {
      void staff.refetch()
      void days.refetch()
    },
  }
}

export function countPresence(rows: RosterRow[]) {
  const n = (...k: PresenceKey[]) => rows.filter((r) => k.includes(r.presence.key)).length
  return { in: n('in', 'late', 'home'), late: n('late'), home: n('home'), notIn: n('notIn'), away: n('leave', 'absent'), off: n('off'), left: n('left'), missing: n('missing') }
}

export function PersonRow({ row, last, onPress, right, sub }: { row: RosterRow; last?: boolean; onPress?: () => void; right?: string; sub?: string }) {
  const { c } = useTheme()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${row.person.full_name}, ${row.role}, ${row.presence.label}`}
      style={({ pressed }) => ({ backgroundColor: pressed ? c.surfacePressed : 'transparent', paddingLeft: space[4] })}
    >
      <View style={{ paddingRight: space[4], paddingVertical: 10, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, borderBottomColor: c.border, marginLeft: 0 }}>
        <PersonLine person={row.person} role={sub ?? (row.departments[0] ? `${row.role} · ${row.departments[0]}` : row.role)} presence={row.presence} right={right} />
      </View>
    </Pressable>
  )
}
