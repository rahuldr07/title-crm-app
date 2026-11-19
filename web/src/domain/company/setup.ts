import type { SlaRule } from '@/data/budget'
import type { PayConfig, Product } from '@/data/types'
import { companyStore } from './companyStore'
import { stageName } from './naming'
import { currentCounties } from '@/domain/counties/counties'
import { brokenLinks, nextLinkCheck } from '@/domain/counties/links'
import { availOn } from '@/domain/leave/leave'
import { currentLeaveTypes } from '@/domain/leave/leaveStore'
import { now } from '@/shared/lib/clock'
import { defaultRule } from '@/domain/assignment/sla'
import { currentTimeRules } from '@/domain/attendance/timeRules'
import { SHIFTS } from '@/data/people'
import { currentStatuses } from './statuses'

export const underPromised = (sla: SlaRule[], products: readonly Product[]): Product[] => {
  const fb = defaultRule(sla).h
  return products.filter((p) => !sla.some((x) => x.pr === p.id) && p.h > fb)
}

export interface SetupStep {
  key: string
  title: string
  detail: string
  done: boolean
  route: string
  section?: string
  search?: Record<string, string>
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

const listed = (names: readonly string[]) => names.join(', ')

function sameNames(): string[] {
  const names = currentStatuses().map(([, [n]]) => n.trim())
  const keys = names.map((n) => n.toLowerCase())
  return [...new Set(names.filter((n, i) => keys.indexOf(n.toLowerCase()) !== i))]
}

function payGaps(pay: PayConfig): string[] {
  return [
    ...(pay.basicPct > 0 && pay.basicPct <= 100 ? [] : ['basic pay share']),
    ...(pay.ptState ? [] : ['professional tax state']),
    ...(pay.payDay >= 1 && pay.payDay <= 31 ? [] : ['pay day']),
    ...(pay.bankName && pay.bankAcct ? [] : ['salary bank account']),
  ]
}

export function setupSteps(products: readonly Product[]): SetupStep[] {
  const c = companyStore.get()
  const active = c.staff.filter((s) => s.active !== false)
  const empty = c.depts.filter((d) => !active.some((s) => s.dep.includes(d.n) && availOn(s, now()) === 'ok'))
  const twice = sameNames()
  const blank = currentStatuses().some(([, [n]]) => !n.trim())
  const gaps = payGaps(c.pay)
  const shifts = new Set(SHIFTS.map((x) => x.k))
  const offShift = active.filter((s) => s.shift && !shifts.has(s.shift))
  const rules = currentTimeRules()
  const under = underPromised(c.sla, products)
  const sums = [c.budget.base, ...c.budget.over.map((o) => o.shares)].map((x) => Object.values(x).reduce((a, b) => a + b, 0))
  const roleless = c.roles.filter((r) => !active.some((s) => s.r === r.id))
  const broken = brokenLinks().length
  const counties = currentCounties()
  return [
    { key: 'profile', title: 'Company profile', detail: c.profile.name && c.profile.state ? `${c.profile.name}, ${c.profile.state}, ${c.profile.tz}, dates as ${c.profile.dateFormat}` : 'Name the company and its home state', done: !!(c.profile.name && c.profile.state), route: 'settings', section: 'company' },
    { key: 'depts', title: 'Departments and who staffs them', detail: empty.length ? `${listed(empty.map((d) => stageName(d.n)))} ${empty.length === 1 ? 'has' : 'have'} nobody available today, so an order needing ${empty.length === 1 ? 'it' : 'them'} has nowhere to go` : `${plural(c.depts.length, 'department')}, each with someone available today`, done: !empty.length, route: 'settings', section: 'departments' },
    { key: 'workflow', title: 'Workflow stages and names', detail: blank ? 'A status has no name' : twice.length ? `More than one status is called ${listed(twice)}, so the screens cannot tell them apart` : `${plural(c.statuses.length, 'status', 'statuses')}, each with its own name`, done: !blank && !twice.length, route: 'settings', section: 'workflow' },
    { key: 'sla', title: 'Client promise (turnaround)', detail: under.length ? `${under.map((p) => p.id).join(', ')} take longer than the fallback promise; add a rule for each` : `${plural(c.sla.length - 1, 'rule')} plus the fallback`, done: !under.length, route: 'settings', section: 'turnaround' },
    { key: 'budgets', title: 'Stage budgets', detail: sums.every((x) => x === 100) ? 'Every split adds up to 100%' : 'A split does not add up to 100%', done: sums.every((x) => x === 100), route: 'settings', section: 'turnaround', search: { sub: 'Stage budgets' } },
    { key: 'roles', title: 'Roles and who holds them', detail: roleless.length ? `Nobody holds ${listed(roleless.map((r) => r.n))} yet` : `${plural(c.roles.length, 'role')}, each held by someone`, done: !roleless.length, route: 'settings', section: 'roles' },
    { key: 'payroll', title: 'Payroll rules', detail: gaps.length ? `Missing: ${listed(gaps)}` : `Basic ${c.pay.basicPct}% of CTC, PF ${c.pay.pfPct}%, professional tax for ${c.pay.ptState}, paid on day ${c.pay.payDay}`, done: !gaps.length, route: 'settings', section: 'pay' },
    { key: 'leave', title: 'Leave policy', detail: `${plural(currentLeaveTypes().length, 'kind')} of leave`, done: currentLeaveTypes().length > 0, route: 'me/time', search: { part: 'leave', tab: 'Policy' } },
    { key: 'attendance', title: 'Shifts and attendance rules', detail: offShift.length ? `${listed(offShift.map((x) => x.n))} ${offShift.length === 1 ? 'is' : 'are'} on a shift that no longer exists` : `${plural(SHIFTS.length, 'shift')}, everyone on one; ${rules.lateGraceMins} minutes' grace before a late mark`, done: !offShift.length, route: 'time', search: { tab: 'Rules and sites' } },
    { key: 'counties', title: 'Counties and their links', detail: broken ? `${plural(broken, 'link')} not working` : `${plural(counties.length, 'county', 'counties')} covered`, done: counties.length > 0 && !broken, route: 'counties' },
    { key: 'linkcheck', title: 'Link check', detail: now() >= nextLinkCheck() ? 'The check is due: run it' : 'Runs on schedule', done: now() < nextLinkCheck(), route: 'counties', search: { part: 'links' } },
  ]
}
