import { createElement } from 'react'
import type { WireGiven } from '@/domain/assignment/giveOut.api'
import { stepsText } from '@/domain/assignment/stepText'
import { wallNow } from '@/shared/lib/clock'
import { dayLabel, istClock, istDay, zoneLabel } from '@/shared/lib/ist'
import type { TreePerson, TreeStage } from '@/shared/ui/AssignTree'
import type { FlowRow } from './AssignFlow'

export type Show = 'all' | 'rush' | 'over' | 'given'

export const SHOWS: [Show, string][] = [
  ['all', 'All'],
  ['rush', 'Rush'],
  ['over', 'Over target'],
  ['given', 'Given out today'],
]

export const showLabel = (k: Show, label: string, day: string, today: string = istDay(wallNow())): string => (k === 'given' && day !== today ? 'Given out that day' : label)

type Row = WireGiven['rows'][number]

function howPlaced(r: Row): string {
  if (r.source === 'given_out') return r.placed_by_name ? `Given out by ${r.placed_by_name}` : 'Given out'
  if (r.source === 'auto') return 'Automatic'
  if (r.source === 'manual') return 'By hand'
  if (r.source === 'replaced') return 'Replaced'
  return 'Placed'
}

const placedAt = (r: Row, day: string): string => {
  const on = istDay(new Date(r.placed_at))
  return `${on === day ? '' : `${dayLabel(on)} `}${istClock(r.placed_at)} ${zoneLabel()}`
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

export function givenTree(data: WireGiven, q: string, show: Show) {
  const people = new Map<string, TreePerson>(data.people.map((p) => [p.person_id, { id: p.person_id, staffId: p.staff_member_id, name: p.person_name, level: p.level_name, load: p.load, target: p.target }]))
  const over = (id: string) => {
    const p = people.get(id)
    return !!p?.target && p.load > p.target
  }
  const pass: Record<Show, (r: Row) => boolean> = {
    all: () => true,
    rush: (r) => r.tier === 'rush',
    over: (r) => over(r.person_id),
    given: (r) => r.source === 'given_out',
  }
  const find = q.trim().toLowerCase()
  const found = (r: Row) => !find || [r.person_name, r.number, r.client_name].some((t) => t.toLowerCase().includes(find))
  const rows = data.rows.filter((r) => found(r) && pass[show](r))
  const stages: TreeStage[] = rows.map((r) => ({
    key: `${r.order_id}-${r.stage}`,
    orderId: r.order_id,
    stage: r.stage,
    number: r.number,
    client: r.client_name,
    product: r.product_name,
    tier: r.tier,
    deptKey: r.department_id,
    dept: r.department_name,
    deptOrder: r.department_order,
    personId: r.person_id,
    when: createElement('span', null, `${howPlaced(r)} ${placedAt(r, data.day)}`),
    reason: r.reason,
    steps: stepsText(r.trace, r.department_name, r.product_name),
  }))
  const who = new Set(rows.map((r) => r.person_id))
  const rush = rows.filter((r) => r.tier === 'rush').length
  const flow: FlowRow[] = rows.map((r) => ({ client: r.client_name, dept: r.department_name, personId: r.person_id, person: r.person_name }))
  return {
    stages,
    people,
    flow,
    personKeys: [...new Set(data.rows.map((r) => `p:${r.department_id}:${r.person_id}`))],
    counts: {
      all: data.rows.length,
      rush: data.rows.filter(pass.rush).length,
      over: new Set(data.rows.filter(pass.over).map((r) => r.person_id)).size,
      given: data.rows.filter(pass.given).length,
    } satisfies Record<Show, number>,
    summary: [plural(rows.length, 'stage'), plural(who.size, 'person', 'people'), rush ? `${rush} rush` : ''].filter(Boolean).join(' · '),
  }
}
